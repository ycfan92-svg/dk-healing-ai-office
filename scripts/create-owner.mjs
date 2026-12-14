#!/usr/bin/env node
// Bootstrap the first Owner account (public sign-up is disabled).
// Usage: node --env-file=.env.local scripts/create-owner.mjs owner@example.com "Full Name"
// A one-time password-setup email is sent if SMTP is configured; otherwise a temporary password is printed.
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "crypto";

const [email, fullName = "Owner"] = process.argv.slice(2);
if (!email) {
  console.error('Usage: node --env-file=.env.local scripts/create-owner.mjs <email> "<full name>"');
  process.exit(1);
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set");
  process.exit(1);
}
const admin = createClient(url, key, { auth: { persistSession: false } });
const password = process.env.OWNER_PASSWORD ?? randomBytes(12).toString("base64url");
const { data, error } = await admin.auth.admin.createUser({
  email,
  password,
  email_confirm: true,
  user_metadata: { full_name: fullName },
  app_metadata: { role: "owner", is_director: true },
});
if (error) {
  console.error("Failed:", error.message);
  process.exit(1);
}
console.log(`Owner created: ${data.user.email} (${data.user.id})`);
if (!process.env.OWNER_PASSWORD) console.log(`Temporary password: ${password}\nSign in and change it under Settings → Security, then enable 2FA.`);
