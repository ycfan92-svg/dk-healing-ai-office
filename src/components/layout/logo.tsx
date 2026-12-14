"use client";
import { useState } from "react";
import Link from "next/link";

/** Logo slot (top-left). Shows the company logo uploaded in Settings → Company; falls back to the DK monogram. */
export function Logo({ compact }: { compact?: boolean }) {
  const [img, setImg] = useState(true);
  return (
    <Link href="/overview" className="flex items-center gap-2.5">
      {img ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/api/public/logo" alt="DK Healing" className="size-8 rounded-lg object-contain" onError={() => setImg(false)} />
      ) : (
        <span className="grid size-8 place-items-center rounded-lg border border-gold/40 bg-gold-soft text-[13px] font-semibold tracking-tight text-gold">DK</span>
      )}
      {!compact && (
        <span className="leading-tight">
          <span className="block text-[13px] font-semibold tracking-tight">DK Healing</span>
          <span className="block text-[10px] uppercase tracking-[0.14em] text-muted">AI Office</span>
        </span>
      )}
    </Link>
  );
}
