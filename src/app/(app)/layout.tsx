import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { BottomNav } from "@/components/layout/bottom-nav";
import { hqEnabled } from "@/lib/hq/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const supabase = await createClient();

  // Two-factor: if the user has a verified factor, require AAL2 for the whole app.
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") redirect("/mfa");
  if (session.profile.require_mfa && aal?.currentLevel !== "aal2") redirect("/mfa/setup");

  const hq = await hqEnabled();
  const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", session.userId).is("read_at", null);

  return (
    <div className="flex min-h-dvh">
      <Sidebar role={session.role} hq={hq} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar name={session.profile.full_name} email={session.email} role={session.role} unread={count ?? 0} hq={hq} />
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-12">{children}</main>
      </div>
      <BottomNav role={session.role} />
    </div>
  );
}
