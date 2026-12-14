// Dev helper: prints a Cookie header for a signed-in user (for smoke tests with curl).
import { createServerClient } from "@supabase/ssr";
const [email, password] = process.argv.slice(2);
const jar = new Map();
const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
  cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (c) => c.forEach(({ name, value }) => jar.set(name, value)) },
});
const { error } = await sb.auth.signInWithPassword({ email, password });
if (error) { console.error(error.message); process.exit(1); }
console.log([...jar].map(([n, v]) => `${n}=${v}`).join("; "));
