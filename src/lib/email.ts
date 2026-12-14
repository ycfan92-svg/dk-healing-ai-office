import "server-only";
import { Resend } from "resend";
import { serverEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export function emailConfigured() {
  const e = serverEnv();
  return !!(e.resendApiKey && e.emailFrom);
}

/** Sends an email via Resend and records it in email_logs. Never called by AI — only by explicit user actions. */
export async function sendEmail(input: {
  to: string[]; subject: string; html: string; template: string; entityType?: string; entityId?: string;
  attachments?: { filename: string; content: Buffer }[];
}) {
  const supabase = await createClient();
  const env = serverEnv();
  if (!emailConfigured()) {
    await supabase.from("email_logs").insert({ to_addresses: input.to, subject: input.subject, template: input.template, entity_type: input.entityType, entity_id: input.entityId, status: "skipped", error: "Email not configured" });
    throw new Error("Email is not configured on the server (RESEND_API_KEY / EMAIL_FROM)");
  }
  const resend = new Resend(env.resendApiKey);
  const { data, error } = await resend.emails.send({ from: env.emailFrom, to: input.to, subject: input.subject, html: input.html, attachments: input.attachments });
  await supabase.from("email_logs").insert({
    to_addresses: input.to, subject: input.subject, template: input.template, entity_type: input.entityType, entity_id: input.entityId,
    provider_id: data?.id ?? null, status: error ? "failed" : "sent", error: error?.message ?? null,
  });
  if (error) throw new Error(`Email failed: ${error.message}`);
  return data?.id;
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function emailLayout(title: string, body: string) {
  return `<!doctype html><html><body style="margin:0;background:#faf8f3;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1f1f1f">
<div style="max-width:560px;margin:0 auto;padding:32px 20px">
<div style="font-size:13px;letter-spacing:.12em;color:#9c7b3c;font-weight:600">DK HEALING</div>
<h1 style="font-size:20px;margin:12px 0 16px">${escapeHtml(title)}</h1>
<div style="background:#fff;border:1px solid #e7e2d8;border-radius:12px;padding:20px;font-size:14px;line-height:1.6">${body}</div>
<p style="font-size:11px;color:#6b6a66;margin-top:16px">This is a computer-generated message from DK Healing AI Office.</p>
</div></body></html>`;
}
