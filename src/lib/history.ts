import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Audit history for a record (visible to the Owner via RLS; others get an empty list). */
export async function getHistory(entityType: string, entityId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("audit_logs")
    .select("id, occurred_at, actor_email, action, changed_fields, summary")
    .eq("entity_type", entityType)
    .eq("entity_id", entityId)
    .order("occurred_at", { ascending: false })
    .limit(50);
  return data ?? [];
}
