"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { check, run, type ActionResult } from "@/lib/action";
import { firstError } from "@/lib/validation";
import { env } from "@/lib/env";
import { emailConfigured, emailLayout, escapeHtml, sendEmail } from "@/lib/email";
import { ROLES } from "@/lib/permissions";

const Invite = z.object({
  email: z.string().trim().toLowerCase().email(),
  full_name: z.string().trim().min(1).max(200),
  role: z.enum(ROLES as [string, ...string[]]),
  department: z.string().trim().max(100).optional(),
  is_director: z.enum(["yes", "no", ""]).optional(),
});

/** Owner-only. Creates the account and returns a one-time set-password link (also emailed when email is configured). */
export async function inviteUser(raw: Record<string, string>): Promise<ActionResult<{ link: string; emailed: boolean }>> {
  return run(async () => {
    await assertCapability("users.manage");
    const p = Invite.safeParse(raw);
    if (!p.success) throw new Error(firstError(p.error));
    const v = p.data;
    const admin = createAdminClient();
    const { data, error } = await admin.auth.admin.generateLink({ type: "invite", email: v.email, options: { data: { full_name: v.full_name } } });
    if (error) throw new Error(error.message.includes("already") ? "A user with this email already exists" : error.message);
    const userId = data.user.id;
    const meta = { role: v.role, is_director: v.is_director === "yes" || v.role === "owner", ...(v.department ? { department: v.department } : {}) };
    const upd = await admin.auth.admin.updateUserById(userId, { app_metadata: meta });
    if (upd.error) throw new Error(upd.error.message);
    const link = `${env.appUrl}/auth/callback?token_hash=${encodeURIComponent(data.properties.hashed_token)}&type=invite`;
    let emailed = false;
    if (emailConfigured()) {
      try {
        await sendEmail({
          to: [v.email], subject: "You are invited to DK Healing AI Office", template: "invite", entityType: "user", entityId: userId,
          html: emailLayout("Welcome to DK Healing AI Office", `<p>Hi ${escapeHtml(v.full_name)},</p><p>An account has been created for you. Click below to set your password.</p><p><a href="${link}">Set my password</a></p><p style="color:#6b6a66;font-size:12px">This link can be used once.</p>`),
        });
        emailed = true;
      } catch { /* the owner still gets the link to share */ }
    }
    const supabase = await createClient();
    await supabase.rpc("log_action", { p_action: "user.invite", p_entity_type: "user", p_entity_id: userId, p_summary: `Invited ${v.email} as ${v.role}` });
    revalidatePath("/users");
    return { link, emailed };
  });
}

const Update = z.object({
  role: z.enum(ROLES as [string, ...string[]]),
  department: z.string().trim().max(100).optional(),
  is_director: z.enum(["yes", "no"]),
  require_mfa: z.enum(["yes", "no"]),
});

export async function updateUser(id: string, raw: Record<string, string>): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("users.manage");
    const p = Update.safeParse(raw);
    if (!p.success) throw new Error(firstError(p.error));
    const v = p.data;
    const supabase = await createClient();
    // profiles_guard enforces owner-only and "never remove the last owner"
    check(await supabase.from("profiles").update({ role: v.role as "employee", department: v.department || null, is_director: v.is_director === "yes", require_mfa: v.require_mfa === "yes" }).eq("id", id));
    const admin = createAdminClient();
    await admin.auth.admin.updateUserById(id, { app_metadata: { role: v.role, is_director: v.is_director === "yes" } });
    revalidatePath("/users");
    return undefined;
  });
}

/** Deactivation blocks sign-in (Auth ban) and hides the user from workflows; history is kept. */
export async function setUserActive(id: string, active: boolean): Promise<ActionResult> {
  return run(async () => {
    const s = await assertCapability("users.manage");
    if (id === s.userId && !active) throw new Error("You cannot deactivate yourself");
    const supabase = await createClient();
    const { data: target } = await supabase.from("profiles").select("role").eq("id", id).single();
    if (!active && target?.role === "owner") {
      const { count } = await supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "owner").eq("is_active", true);
      if ((count ?? 0) <= 1) throw new Error("Cannot deactivate the last active Owner");
    }
    check(await supabase.from("profiles").update({ is_active: active }).eq("id", id));
    const admin = createAdminClient();
    const r = await admin.auth.admin.updateUserById(id, { ban_duration: active ? "none" : "876000h" });
    if (r.error) throw new Error(r.error.message);
    revalidatePath("/users");
    return undefined;
  });
}

export async function resetMfa(id: string): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("users.manage");
    const admin = createAdminClient();
    const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: id });
    if (error) throw new Error(error.message);
    for (const f of data.factors) await admin.auth.admin.mfa.deleteFactor({ userId: id, id: f.id });
    const supabase = await createClient();
    await supabase.rpc("log_action", { p_action: "user.mfa_reset", p_entity_type: "user", p_entity_id: id, p_summary: "Two-factor authentication reset" });
    revalidatePath("/users");
    return undefined;
  });
}

/** Owner-only. Returns a one-time password-reset link to share with the user (no email service needed). */
export async function passwordResetLink(id: string): Promise<ActionResult<{ link: string; emailed: boolean }>> {
  return run(async () => {
    await assertCapability("users.manage");
    const admin = createAdminClient();
    const { data: u, error: ue } = await admin.auth.admin.getUserById(id);
    if (ue || !u.user?.email) throw new Error(ue?.message ?? "User not found");
    const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email: u.user.email });
    if (error) throw new Error(error.message);
    const link = `${env.appUrl}/auth/callback?token_hash=${encodeURIComponent(data.properties.hashed_token)}&type=recovery`;
    const supabase = await createClient();
    await supabase.rpc("log_action", { p_action: "user.password_reset_link", p_entity_type: "user", p_entity_id: id, p_summary: `Password reset link created for ${u.user.email}` });
    return { link, emailed: false };
  });
}
