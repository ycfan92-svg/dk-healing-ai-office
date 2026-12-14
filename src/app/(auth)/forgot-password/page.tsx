"use client";
import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";

export default function ForgotPasswordPage() {
  const { t } = useT();
  const [sent, setSent] = useState(false);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email"));
    await createClient().auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/auth/callback?next=/auth/update-password` });
    setSent(true);
  }
  return sent ? (
    <p className="text-sm">{t("auth.reset_sent")} <Link href="/login" className="text-gold">{t("auth.sign_in")}</Link></p>
  ) : (
    <form onSubmit={onSubmit} className="space-y-4">
      <h1 className="text-lg font-semibold">{t("auth.forgot")}</h1>
      <Field label={t("auth.email")}><Input name="email" type="email" required /></Field>
      <Button className="w-full" type="submit">{t("auth.send_reset")}</Button>
    </form>
  );
}
