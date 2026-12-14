import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Forbidden() {
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <ShieldAlert className="mx-auto size-10 text-gold" />
      <h1 className="mt-4 text-lg font-semibold">No access · 无访问权限</h1>
      <p className="mt-2 text-sm text-muted">Your role does not include this area. Ask the Owner if you need access.<br />您的角色没有此页面的权限，如需访问请联系 Owner。</p>
      <Button asChild variant="outline" className="mt-6"><Link href="/overview">Back to overview</Link></Button>
    </div>
  );
}
