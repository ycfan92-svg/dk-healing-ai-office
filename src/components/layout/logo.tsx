import Link from "next/link";

/** Logo slot: replace /public/brand/logo.svg with the official DK Healing logo. */
export function Logo({ compact }: { compact?: boolean }) {
  return (
    <Link href="/overview" className="flex items-center gap-2.5">
      <span className="grid size-8 place-items-center rounded-lg border border-gold/40 bg-gold-soft text-[13px] font-semibold tracking-tight text-gold">DK</span>
      {!compact && (
        <span className="leading-tight">
          <span className="block text-[13px] font-semibold tracking-tight">DK Healing</span>
          <span className="block text-[10px] uppercase tracking-[0.14em] text-muted">AI Office</span>
        </span>
      )}
    </Link>
  );
}
