import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { env, serverEnv } from "@/lib/env";

/**
 * Service-role client. BYPASSES RLS — only use after an explicit permission
 * check in server code (signed storage URLs, package generation, user admin).
 */
export function createAdminClient() {
  const key = serverEnv().supabaseSecretKey;
  if (!key) throw new Error("SUPABASE_SECRET_KEY is not configured");
  return createClient<Database>(env.supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
