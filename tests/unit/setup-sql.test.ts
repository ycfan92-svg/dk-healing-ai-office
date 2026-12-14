import { readFileSync, readdirSync } from "fs";
import { describe, expect, it } from "vitest";

describe("supabase/deploy/setup.sql", () => {
  it("contains every migration (run `npm run db:bundle` after adding one)", () => {
    const bundle = readFileSync("supabase/deploy/setup.sql", "utf8");
    for (const f of readdirSync("supabase/migrations").filter((n) => n.endsWith(".sql"))) {
      expect(bundle, f).toContain(readFileSync(`supabase/migrations/${f}`, "utf8"));
    }
  });
});
