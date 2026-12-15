// Central access to environment variables. Server-only secrets must never be
// imported into client components (see src/lib/supabase/admin.ts — "server-only").
/** Accepts the Supabase URL with stray paths/slashes (e.g. ".../rest/v1/") and keeps only the origin. */
export function normalizeSupabaseUrl(raw: string | undefined): string {
  const v = (raw ?? "").trim();
  if (!v) return "";
  try {
    return new URL(v).origin;
  } catch {
    return v.replace(/\/+$/, "");
  }
}

export const env = {
  supabaseUrl: normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL),
  supabasePublishableKey:
    (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim(),
  appUrl: (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").trim().replace(/\/+$/, ""),
};

export function serverEnv() {
  return {
    supabaseSecretKey: (process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim(),
    anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? "",
    ocrModel: process.env.OCR_MODEL ?? "claude-opus-5-5",
    resendApiKey: process.env.RESEND_API_KEY ?? "",
    emailFrom: process.env.EMAIL_FROM ?? "",
    secureLinkTtlHours: Number(process.env.SECURE_LINK_TTL_HOURS ?? 72),
  };
}
