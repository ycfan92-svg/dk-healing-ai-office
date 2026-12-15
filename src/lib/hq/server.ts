import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { serverEnv } from "@/lib/env";

export type HqStatus = { installed: boolean; flags: Record<string, boolean> };

/**
 * Whether the HQ database upgrade (migration 0009) has been run, and the feature flags.
 * The website keeps working before the upgrade: HQ simply stays hidden.
 */
export const getHqStatus = cache(async (): Promise<HqStatus> => {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from("feature_flags").select("key, enabled");
    if (error || !data) return { installed: false, flags: {} };
    return { installed: true, flags: Object.fromEntries(data.map((f) => [f.key, f.enabled])) };
  } catch {
    return { installed: false, flags: {} };
  }
});

export async function hqEnabled() {
  const s = await getHqStatus();
  return s.installed && !!s.flags.hq;
}

/** AI provider key present on the server (env). Paid calls still need the owner's kill switch + budget. */
export function aiProviderConfigured() {
  try { return !!serverEnv().anthropicApiKey; } catch { return false; }
}

export function emailConfigured() {
  return !!process.env.RESEND_API_KEY;
}
