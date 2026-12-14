"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertCapability, assertSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { check, run, type ActionResult } from "@/lib/action";
import { firstError } from "@/lib/validation";

const opt = (max = 200) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));

const Profile = z.object({
  full_name: z.string().trim().min(1).max(200), phone: opt(50), department: opt(100), position: opt(100),
  bank_name: opt(100), bank_account_name: opt(200), bank_account_number: z.string().trim().regex(/^[0-9 -]*$/, "Digits only").max(40).optional().transform((v) => (v ? v : null)),
});

export async function updateProfile(raw: Record<string, string>): Promise<ActionResult> {
  return run(async () => {
    const s = await assertSession();
    const p = Profile.safeParse(raw);
    if (!p.success) throw new Error(firstError(p.error));
    const supabase = await createClient();
    check(await supabase.from("profiles").update(p.data).eq("id", s.userId));
    revalidatePath("/settings");
    return undefined;
  });
}

const Company = z.object({
  legal_name: z.string().trim().min(1).max(200), trading_name: opt(), entity_type: z.enum(["sdn_bhd", "sole_proprietorship", "partnership", "llp", "other"]),
  registration_number: opt(50), old_registration_number: opt(50), tin: opt(50), sst_registered: z.enum(["yes", "no"]).transform((v) => v === "yes"), sst_number: opt(50),
  msic_code: z.string().trim().regex(/^(\d{5})?$/, "MSIC code is 5 digits").optional().transform((v) => (v ? v : null)), business_activity_description: opt(300),
  address_line1: opt(), address_line2: opt(), city: opt(100), postcode: opt(10), state: opt(100), country: z.string().trim().min(1).max(100),
  phone: opt(50), email: z.string().trim().email().optional().or(z.literal("")).transform((v) => (v ? v : null)), website: opt(),
  financial_year_start_month: z.coerce.number().int().min(1).max(12),
  bank_name: opt(100), bank_account_name: opt(), bank_account_number: opt(40), bank_swift: opt(20),
  invoice_payment_terms: opt(500), invoice_notes: opt(1000), invoice_footer: z.string().trim().min(1).max(500), default_tax_rate: z.coerce.number().min(0).max(100),
  accountant_full_access: z.enum(["yes", "no"]).transform((v) => v === "yes"),
});

export async function updateCompany(raw: Record<string, string>): Promise<ActionResult> {
  return run(async () => {
    const s = await assertCapability("settings.manage");
    const p = Company.safeParse(raw);
    if (!p.success) throw new Error(firstError(p.error));
    const supabase = await createClient();
    check(await supabase.from("company_settings").update({ ...p.data, updated_by: s.userId }).eq("id", 1));
    revalidatePath("/settings");
    return undefined;
  });
}

/** Logo / payment QR upload. PNG or JPEG only (embedded in PDFs), max 2 MB, stored in the private "company" bucket. */
export async function uploadCompanyAsset(kind: "logo" | "qr", form: FormData): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("settings.manage");
    const file = form.get("file");
    if (!(file instanceof File)) throw new Error("Choose a file");
    if (!["image/png", "image/jpeg"].includes(file.type)) throw new Error("Use a PNG or JPEG image");
    if (file.size > 2 * 1024 * 1024) throw new Error("Image must be under 2 MB");
    const buf = Buffer.from(await file.arrayBuffer());
    const sig = buf.subarray(0, 4).toString("hex");
    if (!(sig.startsWith("89504e47") || sig.startsWith("ffd8ff"))) throw new Error("File is not a valid PNG/JPEG image");
    const path = `${kind}-${Date.now()}.${file.type === "image/png" ? "png" : "jpg"}`;
    const admin = createAdminClient();
    const up = await admin.storage.from("company").upload(path, buf, { contentType: file.type });
    if (up.error) throw new Error(up.error.message);
    const supabase = await createClient();
    check(await supabase.from("company_settings").update(kind === "logo" ? { logo_path: path } : { payment_qr_path: path }).eq("id", 1));
    revalidatePath("/", "layout");
    return undefined;
  });
}

const Category = z.object({ name: z.string().trim().min(1).max(100), name_zh: opt(100), account_code: opt(30), description: opt(300), is_active: z.enum(["yes", "no"]).default("yes").transform((v) => v === "yes"), sort_order: z.coerce.number().int().default(100) });

export async function saveCategory(id: string | null, raw: Record<string, string>): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("settings.manage");
    const p = Category.safeParse(raw);
    if (!p.success) throw new Error(firstError(p.error));
    const supabase = await createClient();
    if (id) check(await supabase.from("expense_categories").update(p.data).eq("id", id));
    else check(await supabase.from("expense_categories").insert(p.data));
    revalidatePath("/settings");
    return undefined;
  });
}

const Unit = z.object({ name: z.string().trim().min(1).max(100), name_zh: opt(100), account_code: opt(30), is_active: z.enum(["yes", "no"]).default("yes").transform((v) => v === "yes"), sort_order: z.coerce.number().int().default(100) });

export async function saveUnit(id: string | null, raw: Record<string, string>): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("settings.manage");
    const p = Unit.safeParse(raw);
    if (!p.success) throw new Error(firstError(p.error));
    const supabase = await createClient();
    if (id) check(await supabase.from("business_units").update(p.data).eq("id", id));
    else check(await supabase.from("business_units").insert(p.data));
    revalidatePath("/settings");
    return undefined;
  });
}

const Rate = z.object({ currency: z.string().length(3), rate_to_myr: z.coerce.number().positive(), effective_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), source: opt(100) });

/** Exchange rates are entered by Finance (e.g. from Bank Negara Malaysia); never invented by the system. */
export async function addRate(raw: Record<string, string>): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("settings.manage");
    const p = Rate.safeParse(raw);
    if (!p.success) throw new Error(firstError(p.error));
    if (p.data.currency === "MYR") throw new Error("MYR is the base currency");
    const supabase = await createClient();
    const { error } = await supabase.from("exchange_rates").upsert({ ...p.data, source: p.data.source ?? "manual" }, { onConflict: "currency,effective_date" });
    if (error) throw new Error(error.message);
    revalidatePath("/settings");
    return undefined;
  });
}
