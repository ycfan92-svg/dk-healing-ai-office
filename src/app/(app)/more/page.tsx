import { requireSession } from "@/lib/auth";
import { hqEnabled } from "@/lib/hq/server";
import { MoreNav } from "./more-nav";

export default async function MorePage() {
  const s = await requireSession();
  return <MoreNav role={s.role} hq={await hqEnabled()} />;
}
