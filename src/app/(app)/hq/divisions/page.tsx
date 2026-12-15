import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { resolvePeriod } from "@/lib/periods";
import { formatMoney, num } from "@/lib/money";
import { DIVISION_STATUS, lbl } from "@/lib/hq/labels";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyRow, Table, Td, Th } from "@/components/ui/table";
import { PeriodFilter } from "@/components/period-filter";
import { Avatar, HqNotInstalled, hqPage } from "../hq-ui";
import { DivisionForm, UnitDivisionSelect } from "./division-actions";

export const metadata = { title: "Business Divisions" };

export default async function DivisionsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { loc, T, ready, installed } = await hqPage();
  if (!ready) return <HqNotInstalled loc={loc} installed={installed} />;
  const sp = await searchParams;
  const p = resolvePeriod(sp.period, sp.from, sp.to);
  const supabase = await createClient();
  const [perf, divs, units, managers] = await Promise.all([
    supabase.rpc("division_performance", { p_from: p.from, p_to: p.to }),
    supabase.from("business_divisions").select("id, name, name_zh, status, manager_agent_id, ai_agents!business_divisions_manager_fk(id, name, avatar, avatar_color)").order("sort_order"),
    supabase.from("business_units").select("id, name, name_zh, is_active, division_id").order("sort_order"),
    supabase.from("ai_agents").select("id, name, job_title").eq("is_npc", false).order("sort_order"),
  ]);
  const perfById = new Map((perf.data ?? []).map((r) => [r.division_id, r]));
  const divOptions = (divs.data ?? []).filter((d) => d.status !== "archived").map((d) => ({ value: d.id, label: d.name }));
  const managerOptions = (managers.data ?? []).map((a) => ({ value: a.id, label: `${a.name} · ${a.job_title}` }));
  const unmapped = (units.data ?? []).filter((u) => !u.division_id && u.is_active);

  return (
    <div className="space-y-6">
      <PageHeader title={T("品牌板块", "Business divisions")} description={T("四大品牌分别核算收入、支出、利润，共享集团部门。", "Each brand tracks its own revenue, expenses and profit; corporate departments are shared.")}
        actions={<DivisionForm loc={loc} managers={managerOptions} label={T("新增品牌", "New division")} />} />
      <PeriodFilter value={p.key} from={p.from} to={p.to} />
      <Card>
        <Table>
          <thead><tr><Th>{T("品牌", "Division")}</Th><Th>{T("品牌经理", "Manager")}</Th><Th align="right">{T("收入", "Revenue")}</Th><Th align="right">{T("支出", "Expenses")}</Th><Th align="right">{T("利润", "Profit")}</Th><Th align="right" className="hidden md:table-cell">{T("客户", "Customers")}</Th><Th align="right" className="hidden md:table-cell">{T("月目标", "Monthly target")}</Th><Th>{T("状态", "Status")}</Th></tr></thead>
          <tbody>
            {(divs.data ?? []).length === 0 && <EmptyRow colSpan={8}>{T("暂无品牌", "No divisions")}</EmptyRow>}
            {(divs.data ?? []).map((d) => {
              const r = perfById.get(d.id);
              const m = d.ai_agents as { id: string; name: string; avatar: string; avatar_color: string } | null;
              return (
                <tr key={d.id} className="hover:bg-surface-2/50">
                  <Td><Link href={`/hq/divisions/${d.id}`} className="font-medium hover:text-gold">{d.name}</Link><span className="block text-xs text-muted">{d.name_zh}</span></Td>
                  <Td>{m ? <span className="inline-flex items-center gap-1.5"><Avatar avatar={m.avatar} color={m.avatar_color} size="sm" />{m.name}</span> : "—"}</Td>
                  <Td align="right">{formatMoney(r?.revenue ?? 0)}</Td>
                  <Td align="right">{formatMoney(r?.expenses ?? 0)}</Td>
                  <Td align="right" className={num(r?.profit) < 0 ? "text-danger" : ""}>{formatMoney(r?.profit ?? 0)}</Td>
                  <Td align="right" className="hidden md:table-cell">{r?.customers ?? 0}</Td>
                  <Td align="right" className="hidden md:table-cell">{r && num(r.monthly_target_myr) > 0 ? formatMoney(r.monthly_target_myr) : <span className="text-muted">{T("未设定", "Not set")}</span>}</Td>
                  <Td><Badge tone={d.status === "active" ? "success" : d.status === "paused" ? "warning" : "neutral"}>{lbl(loc, DIVISION_STATUS, d.status)}</Badge></Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>

      <Card>
        <CardHeader title={T("收入类别 → 品牌", "Revenue categories → division")}
          description={T("系统用现有「收入类别」判断每笔收入属于哪个品牌。未归属的收入不会计入任何品牌。", "Each income record's revenue category decides its division. Unmapped revenue is not counted in any division.")} />
        <Table>
          <thead><tr><Th>{T("收入类别", "Revenue category")}</Th><Th>{T("所属品牌", "Division")}</Th></tr></thead>
          <tbody>
            {(units.data ?? []).map((u) => (
              <tr key={u.id}>
                <Td>{loc === "zh" && u.name_zh ? u.name_zh : u.name}{!u.is_active && <Badge className="ml-2">{T("停用", "Inactive")}</Badge>}{!u.division_id && u.is_active && <Badge tone="warning" className="ml-2">{T("未归属", "Unmapped")}</Badge>}</Td>
                <Td><UnitDivisionSelect unitId={u.id} value={u.division_id} options={divOptions} /></Td>
              </tr>
            ))}
          </tbody>
        </Table>
        {unmapped.length > 0 && <p className="px-5 py-3 text-xs text-muted">{T(`还有 ${unmapped.length} 个收入类别未归属品牌（例如会员订阅可能属于多个品牌，请按实际情况选择，或到 设置 新增更细的收入类别）。`, `${unmapped.length} categories are unmapped. Pick a division, or add more specific categories in Settings.`)}</p>}
      </Card>
    </div>
  );
}
