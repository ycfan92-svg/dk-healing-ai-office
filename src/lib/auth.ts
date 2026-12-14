import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { can, type Capability, type Role } from "@/lib/permissions";
import type { Database } from "@/lib/database.types";

export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type Session = { userId: string; email: string; profile: Profile; role: Role };

/** Current user + profile (cached per request). Returns null if signed out or deactivated. */
export const getSession = cache(async (): Promise<Session | null> => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).single();
  if (!profile || !profile.is_active) return null;
  return { userId: user.id, email: user.email ?? profile.email, profile, role: profile.role as Role };
});

export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) redirect("/login");
  return s;
}

/** Use in pages: redirects users without the capability to the overview/home. */
export async function requireCapability(cap: Capability): Promise<Session> {
  const s = await requireSession();
  if (!can(s.role, cap)) redirect("/forbidden");
  return s;
}

/** Use in server actions / route handlers: throws instead of redirecting. */
export async function assertCapability(cap: Capability): Promise<Session> {
  const s = await getSession();
  if (!s) throw new Error("Not signed in");
  if (!can(s.role, cap)) throw new Error("You do not have permission to do this");
  return s;
}

export async function assertSession(): Promise<Session> {
  const s = await getSession();
  if (!s) throw new Error("Not signed in");
  return s;
}
