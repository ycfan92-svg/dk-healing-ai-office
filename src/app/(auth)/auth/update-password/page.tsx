"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";

export default function UpdatePasswordPage() {
  const { t } = useT();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password"));
    if (password.length < 10) return setError("Use at least 10 characters · 至少 10 个字符");
    const { error } = await createClient().auth.updateUser({ password });
    if (error) return setError(error.message);
    router.push("/overview");
    router.refresh();
  }
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <h1 className="text-lg font-semibold">{t("auth.update_password")}</h1>
      <Field label={t("auth.new_password")}><Input name="password" type="password" autoComplete="new-password" required minLength={10} /></Field>
      {error && <p className="text-sm text-danger">{error}</p>}
      <Button className="w-full" type="submit">{t("auth.update_password")}</Button>
    </form>
  );
}
