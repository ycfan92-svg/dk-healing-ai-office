"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";

export function LoginForm({ next }: { next: string }) {
  const { t } = useT();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email: String(fd.get("email")), password: String(fd.get("password")) });
    if (error) {
      // Show the real reason for anything other than a wrong email/password, so setup problems are visible.
      const code = (error as { code?: string }).code;
      setError(code === "invalid_credentials" ? t("auth.invalid")
        : code === "email_not_confirmed" ? t("auth.not_confirmed")
        : `${t("auth.failed")} (${error.message})`);
      setLoading(false);
      return;
    }
    const { data: { user } } = await supabase.auth.getUser();
    const { data: profile } = user ? await supabase.from("profiles").select("is_active").eq("id", user.id).maybeSingle() : { data: null };
    if (!profile || !profile.is_active) {
      await supabase.auth.signOut();
      setError(profile ? t("auth.inactive") : t("auth.no_profile"));
      setLoading(false);
      return;
    }
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
      router.push(`/mfa?next=${encodeURIComponent(next)}`);
    } else {
      router.push(next);
    }
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">{t("auth.welcome")}</h1>
        <p className="mt-1 text-sm text-muted">{t("auth.sign_in_desc")}</p>
      </div>
      <Field label={t("auth.email")}><Input name="email" type="email" autoComplete="email" required /></Field>
      <Field label={t("auth.password")}><Input name="password" type="password" autoComplete="current-password" required /></Field>
      {error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
      <Button type="submit" className="w-full" size="lg" disabled={loading}>{loading ? t("common.loading") : t("auth.sign_in")}</Button>
      <p className="text-center text-xs"><Link href="/forgot-password" className="text-muted hover:text-foreground">{t("auth.forgot")}</Link></p>
    </form>
  );
}
