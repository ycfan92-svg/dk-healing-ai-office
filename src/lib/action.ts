// Uniform result type for server actions so the UI can show real error messages.
export type ActionResult<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };

export function errorMessage(e: unknown): string {
  if (e && typeof e === "object" && "message" in e) {
    const msg = String((e as { message: unknown }).message);
    // Postgres RAISE EXCEPTION messages come through as-is: they are written for end users.
    return msg.replace(/^.*?ERROR:\s*/, "");
  }
  return "Unexpected error";
}

export async function run<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data };
  } catch (e) {
    // Next.js redirect()/notFound() throw special errors that must propagate
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_")) throw e;
    console.error("[action]", e);
    return { ok: false, error: errorMessage(e) };
  }
}

/** Throw a Supabase/PostgREST error as a real Error so run() reports it. */
export function check<T>(res: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (res.error) throw new Error(res.error.message);
  if (res.data === null || res.data === undefined) return res.data as NonNullable<T>;
  return res.data as NonNullable<T>;
}
