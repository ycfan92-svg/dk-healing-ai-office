"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

export function MfaEnroll({ redirectTo }: { redirectTo?: string }) {
  const router = useRouter();
  const [factor, setFactor] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [verified, setVerified] = useState<{ id: string; friendly_name?: string | null }[]>([]);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const { data } = await createClient().auth.mfa.listFactors();
    setVerified((data?.totp ?? []).filter((f) => f.status === "verified"));
  }
  useEffect(() => {
    let live = true;
    createClient().auth.mfa.listFactors().then(({ data }) => { if (live) setVerified((data?.totp ?? []).filter((f) => f.status === "verified")); });
    return () => { live = false; };
  }, []);

  async function start() {
    setBusy(true);
    const sb = createClient();
    // Clean up abandoned, unverified factors first
    const { data } = await sb.auth.mfa.listFactors();
    for (const f of data?.all ?? []) if (f.status === "unverified") await sb.auth.mfa.unenroll({ factorId: f.id });
    const { data: enrolled, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}` });
    setBusy(false);
    if (error) return void toast.error(error.message);
    setFactor({ id: enrolled.id, qr: enrolled.totp.qr_code, secret: enrolled.totp.secret });
  }

  async function verify() {
    if (!factor) return;
    setBusy(true);
    const { error } = await createClient().auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    setBusy(false);
    if (error) return void toast.error(error.message);
    toast.success("Two-factor authentication enabled · 已启用双重验证");
    setFactor(null);
    setCode("");
    await load();
    if (redirectTo) { router.push(redirectTo); router.refresh(); }
  }

  async function remove(id: string) {
    const { error } = await createClient().auth.mfa.unenroll({ factorId: id });
    if (error) return void toast.error(error.message);
    toast.success("Removed");
    load();
  }

  return (
    <div className="space-y-4">
      {verified.length > 0 && (
        <ul className="space-y-2">
          {verified.map((f) => (
            <li key={f.id} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
              <span>✓ {f.friendly_name ?? "Authenticator app"}</span>
              <Button size="sm" variant="ghost" onClick={() => remove(f.id)}>Remove</Button>
            </li>
          ))}
        </ul>
      )}
      {!factor ? (
        <Button onClick={start} disabled={busy} variant={verified.length ? "outline" : "default"}>
          {verified.length ? "Add another authenticator" : "Enable 2FA · 启用双重验证"}
        </Button>
      ) : (
        <div className="space-y-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={factor.qr} alt="TOTP QR code" className="size-44 rounded-lg border border-border bg-white p-2" />
          <p className="break-all font-mono text-xs text-muted">{factor.secret}</p>
          <div className="flex gap-2">
            <Input placeholder="123456" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
            <Button onClick={verify} disabled={busy || code.length !== 6}>Verify</Button>
          </div>
        </div>
      )}
    </div>
  );
}
