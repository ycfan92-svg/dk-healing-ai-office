export function DL({ items, cols = 2 }: { items: { label: React.ReactNode; value: React.ReactNode; wide?: boolean }[]; cols?: 1 | 2 | 3 }) {
  return (
    <dl className={`grid gap-x-6 gap-y-4 ${cols === 3 ? "sm:grid-cols-3" : cols === 1 ? "grid-cols-1" : "sm:grid-cols-2"}`}>
      {items.map((i, k) => (
        <div key={k} className={i.wide ? "sm:col-span-full" : ""}>
          <dt className="text-xs text-muted">{i.label}</dt>
          <dd className="mt-0.5 text-sm break-words">{i.value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
