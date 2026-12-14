export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center justify-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl border border-gold/40 bg-gold-soft text-sm font-semibold text-gold">DK</span>
          <div className="leading-tight">
            <p className="text-sm font-semibold">DK Healing</p>
            <p className="text-[10px] uppercase tracking-[0.16em] text-muted">AI Office</p>
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">{children}</div>
        <p className="mt-6 text-center text-[11px] text-muted">Secured by Supabase Auth · Encrypted in transit (TLS)</p>
      </div>
    </div>
  );
}
