"use client";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatMoney } from "@/lib/money";

const axis = { stroke: "var(--muted)", fontSize: 11, tickLine: false, axisLine: false } as const;
const compact = (v: number) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(v);

function TipBox({ title, rows }: { title: string; rows: { label: string; value: number; color?: string }[] }) {
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2 tabular">
          {r.color && <span className="size-2 rounded-sm" style={{ background: r.color }} />}
          <span className="text-muted">{r.label}</span>
          <span className="ml-auto font-medium">{formatMoney(r.value)}</span>
        </p>
      ))}
    </div>
  );
}

export function TrendChart({ data, labels }: { data: { month: string; revenue: number; expenses: number }[]; labels: { revenue: string; expenses: string } }) {
  return (
    <div>
      <div className="mb-3 flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-chart-1" />{labels.revenue}</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-chart-2" />{labels.expenses}</span>
      </div>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={2} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="month" {...axis} />
            <YAxis {...axis} tickFormatter={compact} width={44} />
            <Tooltip
              cursor={{ fill: "var(--surface-2)" }}
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <TipBox title={String(label)} rows={[
                    { label: labels.revenue, value: Number(payload[0]?.payload.revenue), color: "var(--chart-1)" },
                    { label: labels.expenses, value: Number(payload[0]?.payload.expenses), color: "var(--chart-2)" },
                  ]} />
                ) : null}
            />
            <Bar dataKey="revenue" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={28} />
            <Bar dataKey="expenses" fill="var(--chart-2)" radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function ProfitChart({ data, label }: { data: { month: string; profit: number }[]; label: string }) {
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} barCategoryGap="35%">
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="month" {...axis} />
          <YAxis {...axis} tickFormatter={compact} width={44} />
          <Tooltip cursor={{ fill: "var(--surface-2)" }} content={({ active, payload, label: l }) => active && payload?.length ? <TipBox title={String(l)} rows={[{ label, value: Number(payload[0].value) }]} /> : null} />
          <Bar dataKey="profit" radius={4} maxBarSize={32}>
            {data.map((d) => <Cell key={d.month} fill={d.profit >= 0 ? "var(--chart-1)" : "var(--muted)"} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Ranked horizontal bars (single hue) — used for categories and business units. */
export function RankBars({ data }: { data: { name: string; amount: number; count: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.amount));
  const total = data.reduce((a, d) => a + d.amount, 0) || 1;
  return (
    <ul className="space-y-2.5">
      {data.map((d) => (
        <li key={d.name} className="group" title={`${d.name}: ${formatMoney(d.amount)} · ${d.count}`}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
            <span className="truncate">{d.name}</span>
            <span className="shrink-0 tabular text-muted">{formatMoney(d.amount)} · {((d.amount / total) * 100).toFixed(0)}%</span>
          </div>
          <div className="h-2 rounded-full bg-surface-2">
            <div className="h-2 rounded-full bg-chart-1 transition-opacity group-hover:opacity-80" style={{ width: `${Math.max(2, (d.amount / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
