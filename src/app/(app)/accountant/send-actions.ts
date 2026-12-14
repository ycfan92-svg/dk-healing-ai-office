"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { check, run, type ActionResult } from "@/lib/action";
import { num } from "@/lib/money";
import { createSecureLink, generatePackage } from "@/lib/exports/package";
import { emailConfigured, emailLayout, escapeHtml, sendEmail } from "@/lib/email";
import { env, serverEnv } from "@/lib/env";

const ItemType = z.enum(["expense", "claim", "sales_invoice", "supplier_invoice", "income", "bank_transaction"]);
const Scope = z.object({
  scopeType: z.enum(["month", "range", "selection"]),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  selection: z.array(z.object({ type: ItemType, id: z.string().uuid() })).optional(),
});
type ScopeIn = z.infer<typeof Scope>;
type Item = { entity_type: z.infer<typeof ItemType>; entity_id: string };

async function resolveItems(scope: ScopeIn): Promise<Item[]> {
  const supabase = await createClient();
  if (scope.scopeType === "selection") {
    const sel = scope.selection ?? [];
    if (!sel.length) throw new Error("Select at least one record");
    return sel.map((s) => ({ entity_type: s.type, entity_id: s.id }));
  }
  const { from, to } = scope;
  if (!from || !to || from > to) throw new Error("Choose a valid period");
  const [e, c, s, p, i, b] = await Promise.all([
    supabase.from("expenses").select("id").eq("status", "approved").gte("transaction_date", from).lte("transaction_date", to).limit(5000),
    supabase.from("claims").select("id").in("status", ["approved", "sent_to_accountant", "processing_payment", "reimbursed", "closed"]).gte("period_end", from).lte("period_end", to).limit(5000),
    supabase.from("sales_invoices").select("id").neq("status", "draft").gte("invoice_date", from).lte("invoice_date", to).limit(5000),
    supabase.from("supplier_invoices").select("id").gte("invoice_date", from).lte("invoice_date", to).limit(5000),
    supabase.from("income_records").select("id").eq("is_void", false).gte("income_date", from).lte("income_date", to).limit(5000),
    supabase.from("bank_transactions").select("id").eq("is_void", false).gte("transaction_date", from).lte("transaction_date", to).limit(5000),
  ]);
  const map = (rows: { id: string }[] | null, t: Item["entity_type"]) => (rows ?? []).map((r) => ({ entity_type: t, entity_id: r.id }));
  return [...map(e.data, "expense"), ...map(c.data, "claim"), ...map(s.data, "sales_invoice"), ...map(p.data, "supplier_invoice"), ...map(i.data, "income"), ...map(b.data, "bank_transaction")];
}

export type Preview = {
  counts: Record<string, number>;
  revenue: number; expenses: number; claims: number;
  missingReceipts: number; unapprovedExpenses: number; pendingClaims: number;
};

/** Read-only preview of what a package would contain — nothing is created or sent. */
export async function previewSubmission(raw: ScopeIn): Promise<ActionResult<Preview>> {
  return run(async () => {
    await assertCapability("accountant.send");
    const scope = Scope.parse(raw);
    const items = await resolveItems(scope);
    const supabase = await createClient();
    const ids = (t: Item["entity_type"]) => items.filter((x) => x.entity_type === t).map((x) => x.entity_id);
    const none = ["00000000-0000-0000-0000-000000000000"];
    const pick = (a: string[]) => (a.length ? a.slice(0, 1000) : none);
    const [ex, cl, inc] = await Promise.all([
      supabase.from("expenses").select("amount_myr, receipt_missing, status").in("id", pick(ids("expense"))),
      supabase.from("claims").select("total_amount").in("id", pick(ids("claim"))),
      supabase.from("income_records").select("amount_myr").in("id", pick(ids("income"))),
    ]);
    const counts: Record<string, number> = {};
    for (const it of items) counts[it.entity_type] = (counts[it.entity_type] ?? 0) + 1;
    let unapprovedExpenses = 0, pendingClaims = 0;
    if (scope.scopeType !== "selection") {
      const [u, pc] = await Promise.all([
        supabase.from("expenses").select("id", { count: "exact", head: true }).in("status", ["draft", "pending_approval"]).gte("transaction_date", scope.from!).lte("transaction_date", scope.to!),
        supabase.from("claims").select("id", { count: "exact", head: true }).in("status", ["pending_approval", "returned_for_amendment", "missing_documents"]).gte("period_end", scope.from!).lte("period_end", scope.to!),
      ]);
      unapprovedExpenses = u.count ?? 0;
      pendingClaims = pc.count ?? 0;
    }
    return {
      counts,
      revenue: (inc.data ?? []).reduce((a, r) => a + num(r.amount_myr), 0),
      expenses: (ex.data ?? []).filter((r) => r.status === "approved").reduce((a, r) => a + num(r.amount_myr), 0),
      claims: (cl.data ?? []).reduce((a, r) => a + num(r.total_amount), 0),
      missingReceipts: (ex.data ?? []).filter((r) => r.receipt_missing).length,
      unapprovedExpenses, pendingClaims,
    };
  });
}

const SendInput = Scope.extend({
  title: z.string().trim().min(3).max(200),
  recipientIds: z.array(z.string().uuid()).default([]),
  extraEmails: z.array(z.string().email()).max(10).default([]),
  methods: z.array(z.enum(["portal", "email", "secure_link", "zip"])).min(1, "Choose at least one delivery method"),
  message: z.string().max(2000).optional(),
  confirmed: z.literal(true, { message: "Please confirm before sending" }),
});

/** Creates the submission, builds the package, and sends it. Only ever called from an explicit user confirmation. */
export async function createAndSendSubmission(raw: z.input<typeof SendInput>): Promise<ActionResult<{ id: string; link?: string; emailed: number; warning?: string }>> {
  return run(async () => {
    const s = await assertCapability("accountant.send");
    const v = SendInput.parse(raw);
    if (!v.recipientIds.length && !v.extraEmails.length) throw new Error("Choose at least one recipient");
    if (v.extraEmails.length && !v.methods.includes("secure_link") && !v.methods.includes("email")) throw new Error("External email recipients need the email or secure link method");
    const supabase = await createClient();
    // recipients must be active accountant users
    let recipientEmails: string[] = [];
    if (v.recipientIds.length) {
      const { data: accs } = await supabase.from("profiles").select("id, email, role, is_active").in("id", v.recipientIds);
      const bad = (accs ?? []).filter((a) => a.role !== "accountant" || !a.is_active);
      if (bad.length || (accs ?? []).length !== v.recipientIds.length) throw new Error("Recipients must be active Accountant users");
      recipientEmails = (accs ?? []).map((a) => a.email);
    }
    const items = await resolveItems(v);
    if (!items.length) throw new Error("There are no records in this period to send");

    const { data: sub, error } = await supabase.from("accountant_submissions").insert({
      title: v.title, scope_type: v.scopeType,
      period_start: v.scopeType === "selection" ? null : v.from, period_end: v.scopeType === "selection" ? null : v.to,
      delivery_methods: v.methods, recipient_ids: v.recipientIds, recipient_emails: v.extraEmails, message: v.message || null,
    }).select("id, ref_no").single();
    if (error || !sub) throw new Error(error?.message ?? "Could not create submission");
    for (let i = 0; i < items.length; i += 500) {
      check(await supabase.from("accountant_submission_items").insert(items.slice(i, i + 500).map((it) => ({ ...it, submission_id: sub.id }))));
    }

    const pkg = await generatePackage(sub.id, s.profile.full_name || s.email);
    const admin = createAdminClient();
    check(await admin.from("accountant_submissions").update({
      excel_path: pkg.excelPath, zip_path: pkg.zipPath, package_generated_at: new Date().toISOString(),
      summary: { counts: Object.fromEntries(["expense", "claim", "sales_invoice", "supplier_invoice", "income", "bank_transaction"].map((t) => [t, items.filter((x) => x.entity_type === t).length])), missing: pkg.missing.slice(0, 200), files: pkg.fileCount },
    }).eq("id", sub.id));
    check(await supabase.rpc("mark_submission_sent_wf", { p_submission: sub.id }));

    let link: string | undefined;
    if (v.methods.includes("secure_link")) {
      const sl = await createSecureLink({ submissionId: sub.id, path: pkg.zipPath, fileName: pkg.zipName, createdBy: s.userId });
      link = `${env.appUrl}/d/${sl.token}`;
    }
    let emailed = 0;
    let warning: string | undefined;
    if (v.methods.includes("email")) {
      const to = [...recipientEmails, ...v.extraEmails];
      if (!emailConfigured()) warning = "Email is not configured on the server, so no email was sent. Share the secure link manually.";
      else {
        const portal = `${env.appUrl}/accountant/submissions/${sub.id}`;
        const body = `<p>${escapeHtml(v.message || "Financial records have been shared with you.")}</p>
<p><b>${escapeHtml(v.title)}</b> (${escapeHtml(sub.ref_no ?? "")})${v.from && v.to ? `<br/>Period: ${v.from} – ${v.to}` : ""}</p>
${link ? `<p><a href="${link}">Download the package (ZIP)</a><br/><span style="color:#6b6a66;font-size:12px">This secure link expires in ${serverEnv().secureLinkTtlHours} hours.</span></p>` : ""}
${recipientEmails.length ? `<p><a href="${portal}">Open in the Accountant Portal</a></p>` : ""}`;
        try {
          await sendEmail({ to, subject: `DK Healing accounting package ${sub.ref_no}: ${v.title}`, html: emailLayout(v.title, body), template: "accountant_package", entityType: "accountant_submission", entityId: sub.id });
          emailed = to.length;
        } catch (e) {
          warning = e instanceof Error ? e.message : "Email failed";
        }
      }
    }
    revalidatePath("/accountant");
    return { id: sub.id, link, emailed, warning };
  });
}

export async function regeneratePackage(id: string): Promise<ActionResult> {
  return run(async () => {
    const s = await assertCapability("accountant.send");
    const supabase = await createClient();
    const { data: sub } = await supabase.from("accountant_submissions").select("id, status").eq("id", id).single();
    if (!sub) throw new Error("Not found");
    if (sub.status === "cancelled") throw new Error("This submission was cancelled");
    const pkg = await generatePackage(id, s.profile.full_name || s.email);
    check(await createAdminClient().from("accountant_submissions").update({ excel_path: pkg.excelPath, zip_path: pkg.zipPath, package_generated_at: new Date().toISOString() }).eq("id", id));
    await supabase.rpc("log_action", { p_action: "accountant.regenerate", p_entity_type: "accountant_submission", p_entity_id: id, p_summary: "Package regenerated" });
    revalidatePath(`/accountant/submissions/${id}`);
    return undefined;
  });
}

export async function newSecureLink(id: string, hours: number): Promise<ActionResult<{ link: string }>> {
  return run(async () => {
    const s = await assertCapability("accountant.send");
    const supabase = await createClient();
    const { data: sub } = await supabase.from("accountant_submissions").select("id, zip_path, status").eq("id", id).single();
    if (!sub?.zip_path) throw new Error("Generate the package first");
    if (sub.status === "draft" || sub.status === "cancelled") throw new Error("Package is not sent");
    const name = sub.zip_path.split("/").pop()!;
    const sl = await createSecureLink({ submissionId: id, path: sub.zip_path, fileName: name, createdBy: s.userId, hours: Math.min(Math.max(hours || 72, 1), 24 * 14) });
    await supabase.rpc("log_action", { p_action: "accountant.secure_link", p_entity_type: "accountant_submission", p_entity_id: id, p_summary: `Secure link created (${sl.expiresInHours}h)` });
    revalidatePath(`/accountant/submissions/${id}`);
    return { link: `${env.appUrl}/d/${sl.token}` };
  });
}

export async function revokeSecureLink(linkId: string, submissionId: string): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("accountant.send");
    const supabase = await createClient();
    check(await supabase.from("secure_links").update({ revoked_at: new Date().toISOString() }).eq("id", linkId));
    revalidatePath(`/accountant/submissions/${submissionId}`);
    return undefined;
  });
}
