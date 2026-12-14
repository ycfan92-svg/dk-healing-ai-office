import { formatDateTime } from "@/lib/utils";

export function HistoryList({ items }: { items: { id: number; occurred_at: string; actor_email: string | null; action: string; changed_fields: string[] | null; summary: string | null }[] }) {
  if (!items.length) return <p className="text-sm text-muted">—</p>;
  return (
    <ol className="space-y-3">
      {items.map((h) => (
        <li key={h.id} className="border-l-2 border-border pl-3 text-xs">
          <p className="font-medium">{h.summary ?? (h.action === "INSERT" ? "Created" : h.action === "UPDATE" ? `Updated ${(h.changed_fields ?? []).slice(0, 6).join(", ")}` : h.action)}</p>
          <p className="text-muted">{h.actor_email ?? "system"} · {formatDateTime(h.occurred_at)}</p>
        </li>
      ))}
    </ol>
  );
}
