import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { registerAttachment } from "@/lib/files";

const Body = z.object({
  path: z.string(),
  processedPath: z.string().nullish(),
  fileName: z.string().min(1),
  mime: z.string(),
  kind: z.enum(["receipt", "invoice", "payment_proof", "supporting", "bank_statement", "claim_form", "einvoice", "other"]),
  entityType: z.enum(["expense", "claim", "sales_invoice", "supplier_invoice", "receipt_scan", "bank_transaction", "income"]).nullish(),
  entityId: z.string().uuid().nullish(),
  replacesId: z.string().uuid().nullish(),
});

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  try {
    const att = await registerAttachment({ userId: s.userId, ...parsed.data });
    return NextResponse.json(att);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
