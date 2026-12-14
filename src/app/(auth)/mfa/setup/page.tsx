import { MfaEnroll } from "@/components/mfa-enroll";
export default function MfaSetupPage() {
  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold">Set up two-factor authentication · 设置双重验证</h1>
      <p className="text-sm text-muted">Your account requires 2FA. Scan the QR code with Google Authenticator, 1Password or Authy.</p>
      <MfaEnroll redirectTo="/overview" />
    </div>
  );
}
