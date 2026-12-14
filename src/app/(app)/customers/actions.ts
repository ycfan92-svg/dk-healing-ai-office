"use server";
import { revalidatePath } from "next/cache";
import { assertCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { check, run, type ActionResult } from "@/lib/action";
import { CustomerInput, firstError } from "@/lib/validation";

export async function saveCustomer(id: string | null, raw: Record<string, string>): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    await assertCapability("customers.manage");
    const p = CustomerInput.safeParse(raw);
    if (!p.success) throw new Error(firstError(p.error));
    const supabase = await createClient();
    if (id) {
      check(await supabase.from("customers").update(p.data).eq("id", id));
      revalidatePath(`/customers/${id}`);
      revalidatePath("/customers");
      return { id };
    }
    if (p.data.email) {
      const { data: dup } = await supabase.from("customers").select("ref_no").ilike("email", p.data.email).limit(1);
      if (dup?.length) throw new Error(`A customer with this email already exists (${dup[0].ref_no})`);
    }
    const row = check(await supabase.from("customers").insert(p.data).select("id").single());
    revalidatePath("/customers");
    return { id: row.id };
  });
}

/** Customers are deactivated, never deleted (invoices keep their history). */
export async function setCustomerActive(id: string, active: boolean): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("customers.manage");
    const supabase = await createClient();
    check(await supabase.from("customers").update({ is_active: active }).eq("id", id));
    revalidatePath("/customers");
    revalidatePath(`/customers/${id}`);
    return undefined;
  });
}
