import "server-only";
import { ZipArchive } from "archiver";
import { createHash, randomBytes } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { serverEnv } from "@/lib/env";
import { buildClaimPdf, buildInvoicePdf } from "@/lib/pdf/loaders";
import { renderReceiptPdf } from "@/lib/pdf/documents";
import { loadCompanyAssets } from "@/lib/pdf/common";
import * as R from "./reports";
import { buildPackageWorkbook, type PackageData } from "./workbooks";

type ItemType = "expense" | "claim" | "sales_invoice" | "supplier_invoice" | "income" | "bank_transaction";

function folderName(start: string | null, end: string | null, ref: string) {
  if (start && end && start.slice(0, 7) === end.slice(0, 7)) return `DK_Healing_${start.slice(0, 4)}_${start.slice(5, 7)}_Accounting`;
  if (start && end) return `DK_Healing_${start.replaceAll("-", "")}-${end.replaceAll("-", "")}_Accounting`;
  return `DK_Healing_${ref}_Accounting`;
}

const ext = (name: string, mime: string) => {
  const m = name.match(/\.([a-z0-9]{2,5})$/i);
  if (m) return m[1].toLowerCase();
  return mime === "application/pdf" ? "pdf" : mime.split("/")[1] ?? "bin";
};
const clean = (s: string) => s.replace(/[^\p{L}\p{N}._-]+/gu, "_").replace(/_+/g, "_").slice(0, 60);

/** Loads the records of a submission. Uses the service client — callers must have verified Finance permission first. */
export async function loadSubmissionData(submissionId: string) {
  const db = createAdminClient();
  const { data: sub, error } = await db.from("accountant_submissions").select("*").eq("id", submissionId).single();
  if (error || !sub) throw new Error("Submission not found");
  const { data: items } = await db.from("accountant_submission_items").select("entity_type, entity_id").eq("submission_id", submissionId);
  const by = (t: ItemType) => (items ?? []).filter((i) => i.entity_type === t).map((i) => i.entity_id);
  const scope = (t: ItemType): R.Scope => ({ ids: by(t), redactCustomers: true });
  const salesIds = by("sales_invoice");
  const [expenses, claims, sales, supplier, income, payments, bank, outstanding] = await Promise.all([
    R.loadExpenses(db, scope("expense")),
    R.loadClaims(db, scope("claim")),
    R.loadSalesInvoices(db, scope("sales_invoice")),
    R.loadSupplierInvoices(db, scope("supplier_invoice")),
    R.loadIncome(db, scope("income")),
    R.loadPayments(db, { ids: salesIds }),
    R.loadBankTransactions(db, scope("bank_transaction")),
    R.loadOutstanding(db),
  ]);
  // expenses inside included claims are part of the package too
  const claimIds = claims.map((c) => c.id);
  const extra = claimIds.length ? (await db.from("v_expenses").select("*").in("claim_id", claimIds).neq("status", "void")).data ?? [] : [];
  const seen = new Set(expenses.map((e) => e.id));
  const allExpenses = [...expenses, ...extra.filter((e) => !seen.has(e.id))].sort((a, b) => (a.transaction_date ?? "").localeCompare(b.transaction_date ?? ""));
  const { data: directors } = await db.from("profiles").select("id").eq("is_director", true);
  const dirIds = new Set((directors ?? []).map((d) => d.id));
  const founder = allExpenses.filter((e) => e.funding_source === "personal" && e.paid_by && dirIds.has(e.paid_by) && e.status !== "rejected");
  const pnl = sub.scope_type !== "selection" && sub.period_start && sub.period_end ? await R.loadPnl(db, sub.period_start, sub.period_end) : null;
  const data: PackageData = { expenses: allExpenses, claims, sales, supplier, income, payments, bank, founder, outstanding, pnl };
  return { db, sub, data };
}

export async function generatePackage(submissionId: string, generatedBy: string) {
  const { db, sub, data } = await loadSubmissionData(submissionId);
  const { data: company } = await db.from("company_settings").select("*").eq("id", 1).single();
  const meta = { company: company?.trading_name || company?.legal_name || "DK Healing", from: sub.period_start ?? undefined, to: sub.period_end ?? undefined, generatedBy, ref: sub.ref_no ?? "", title: sub.title, message: sub.message };
  const xlsx = await buildPackageWorkbook(db, data, meta);
  const root = folderName(sub.period_start, sub.period_end, sub.ref_no ?? "package");
  const base = `submissions/${sub.id}`;
  const excelPath = `${base}/01_Financial_Report.xlsx`;

  // ---------- ZIP ----------
  const zip = new ZipArchive({ zlib: { level: 6 } });
  const chunks: Buffer[] = [];
  zip.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((resolve, reject) => { zip.on("end", () => resolve()); zip.on("error", reject); });
  const manifest: string[] = [];
  const add = (path: string, buf: Buffer | string) => { zip.append(buf, { name: `${root}/${path}` }); manifest.push(path); };
  add("01_Financial_Report.xlsx", xlsx);

  const attachmentsFor = async (entity: string, ids: string[]) => {
    if (!ids.length) return [];
    const out: { entity_id: string | null; storage_path: string; file_name: string; mime_type: string; kind: string; bucket: string }[] = [];
    for (let i = 0; i < ids.length; i += 200) {
      const { data: a } = await db.from("attachments").select("entity_id, storage_path, file_name, mime_type, kind, bucket").eq("entity_type", entity).eq("is_current", true).in("entity_id", ids.slice(i, i + 200)).order("created_at");
      out.push(...(a ?? []));
    }
    return out;
  };
  const missing: string[] = [];
  const addAttachments = async (entity: string, rows: { id: string | null; ref_no: string | null }[], folder: string, proofFolder = "07_Payment_Proof") => {
    const refOf = new Map(rows.map((r) => [r.id, r.ref_no ?? "record"]));
    const atts = await attachmentsFor(entity, rows.map((r) => r.id!).filter(Boolean));
    const n = new Map<string, number>();
    for (const a of atts) {
      const ref = refOf.get(a.entity_id) ?? "record";
      const k = (n.get(ref) ?? 0) + 1;
      n.set(ref, k);
      const target = a.kind === "payment_proof" ? proofFolder : a.kind === "bank_statement" ? "06_Bank_Statements" : folder;
      try {
        const { data: blob, error } = await db.storage.from(a.bucket).download(a.storage_path);
        if (error || !blob) throw error ?? new Error("missing");
        add(`${target}/${ref}_${k}_${clean(a.file_name.replace(/\.[^.]+$/, ""))}.${ext(a.file_name, a.mime_type)}`, Buffer.from(await blob.arrayBuffer()));
      } catch {
        missing.push(`${ref}: could not read ${a.file_name}`);
      }
    }
  };

  await addAttachments("expense", data.expenses, "02_Expense_Receipts");
  for (const e of data.expenses) if (e.receipt_missing) missing.push(`${e.ref_no}: receipt marked as missing`);

  for (const c of data.claims) {
    const pdf = await buildClaimPdf(db, c.id);
    if (pdf) add(`03_Claim_Forms/${pdf.name}`, pdf.buf);
  }
  await addAttachments("claim", data.claims, "03_Claim_Forms");

  for (const s of data.sales) {
    const pdf = await buildInvoicePdf(db, s.id!);
    if (pdf) add(`04_Sales_Invoices/${pdf.name}`, pdf.buf);
  }
  await addAttachments("sales_invoice", data.sales, "04_Sales_Invoices");
  // official receipts for payments received
  if (data.payments.length && company) {
    const { logo } = await loadCompanyAssets(company);
    for (const p of data.payments.filter((x) => !x.is_void && x.kind !== "refund")) {
      const { data: inv } = await db.from("sales_invoices").select("*").eq("id", p.invoice_id).single();
      if (!inv) continue;
      const buf = await renderReceiptPdf({ company, inv, pay: p, logo });
      add(`07_Payment_Proof/${p.receipt_no ?? p.id}.pdf`, buf);
    }
  }

  await addAttachments("supplier_invoice", data.supplier, "05_Supplier_Invoices");
  for (const s of data.supplier) if (!manifest.some((m) => m.startsWith(`05_Supplier_Invoices/${s.ref_no}_`))) missing.push(`${s.ref_no}: no supplier invoice document attached`);

  await addAttachments("bank_transaction", data.bank, "06_Bank_Statements");
  await addAttachments("income", data.income, "07_Payment_Proof");

  for (const f of ["02_Expense_Receipts", "03_Claim_Forms", "04_Sales_Invoices", "05_Supplier_Invoices", "06_Bank_Statements", "07_Payment_Proof"]) {
    if (!manifest.some((m) => m.startsWith(`${f}/`))) zip.append("", { name: `${root}/${f}/` });
  }
  add("README.txt", [
    `${meta.title} (${meta.ref})`,
    `${meta.company}`,
    meta.from && meta.to ? `Period: ${meta.from} to ${meta.to}` : "Scope: selected records",
    `Generated: ${new Date().toISOString()} by ${generatedBy}`,
    "",
    "Folders: 01 Financial report (Excel, 11 sheets) · 02 Expense receipts · 03 Claim forms · 04 Sales invoices · 05 Supplier invoices · 06 Bank statements · 07 Payment proof",
    "Sales invoices in this package are not LHDN-validated e-Invoices unless the Excel report states otherwise.",
    "",
    missing.length ? `Items needing attention (${missing.length}):\n- ${missing.join("\n- ")}` : "No missing documents detected.",
  ].join("\n"));
  await zip.finalize();
  await done;
  const zipBuf = Buffer.concat(chunks);
  const zipName = `${root}.zip`;
  const zipPath = `${base}/${zipName}`;

  const up1 = await db.storage.from("exports").upload(excelPath, xlsx, { upsert: true, contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  if (up1.error) throw new Error(`Could not store Excel: ${up1.error.message}`);
  const up2 = await db.storage.from("exports").upload(zipPath, zipBuf, { upsert: true, contentType: "application/zip" });
  if (up2.error) throw new Error(`Could not store ZIP: ${up2.error.message}`);
  return { excelPath, zipPath, zipName, zipBuf, xlsx, missing, fileCount: manifest.length, data, sub };
}

/** Creates a hashed, expiring download token. Only the raw token goes to the recipient. */
export async function createSecureLink(input: { submissionId: string; path: string; fileName: string; createdBy: string; hours?: number; maxDownloads?: number }) {
  const db = createAdminClient();
  const token = randomBytes(24).toString("base64url");
  const hours = input.hours ?? serverEnv().secureLinkTtlHours;
  const { error } = await db.from("secure_links").insert({
    token_hash: hashToken(token), submission_id: input.submissionId, bucket: "exports", file_path: input.path, file_name: input.fileName,
    expires_at: new Date(Date.now() + hours * 3600_000).toISOString(), max_downloads: input.maxDownloads ?? 10, created_by: input.createdBy,
  });
  if (error) throw new Error(error.message);
  return { token, expiresInHours: hours };
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
