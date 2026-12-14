"use client";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";

export function MonthPicker({ value }: { value: string }) {
  const router = useRouter();
  return <Input type="month" defaultValue={value} className="w-44" onChange={(e) => e.target.value && router.push(`/closing?month=${e.target.value}`)} />;
}
