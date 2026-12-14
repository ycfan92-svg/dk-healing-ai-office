import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { createUploadTarget } from "@/lib/files";

const Body = z.object({ fileName: z.string().min(1).max(300), mime: z.string(), size: z.number().int().positive() });

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  if (s.role === "customer_service") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  try {
    const target = await createUploadTarget(s.userId, parsed.data.fileName, parsed.data.mime, parsed.data.size);
    return NextResponse.json(target);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
