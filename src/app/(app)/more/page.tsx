import { requireSession } from "@/lib/auth";
import { MoreNav } from "./more-nav";

export default async function MorePage() {
  const s = await requireSession();
  return <MoreNav role={s.role} />;
}
