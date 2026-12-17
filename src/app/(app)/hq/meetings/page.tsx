import Link from "next/link";
import { Database } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { isoAgo, lbl, MEETING_KIND, MEETING_STATUS, meetingTone, SHIFT_NAME } from "@/lib/hq/labels";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Stat } from "@/components/ui/stat";
import { EmptyRow, Table, Td, Th } from "@/components/ui/table";
import { AgentChip, HqNotInstalled, hqPage, SubNav } from "../hq-ui";
import { CallMeetingButton } from "./meeting-actions";

export const metadata = { title: "Meeting Centre" };
const KINDS = ["executive", "sales", "finance", "administration", "technology", "creative"] as const;

export default async function MeetingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { loc, T, ready, installed } = await hqPage();
  if (!ready) return <HqNotInstalled loc={loc} installed={installed} />;
  const sp = await searchParams;
  const view = sp.view === "handover" ? "handover" : "meetings";
  const supabase = await createClient();
  const [meetings, agents, autos, handovers] = await Promise.all([
    supabase.from("hq_meetings").select("id, ref_no, kind, title, status, chair_agent_id, participant_ids, decisions, cancel_reason, started_at, ended_at, created_at").order("created_at", { ascending: false }).limit(60),
    supabase.from("ai_agents").select("id, name, avatar, avatar_color"),
    supabase.from("hq_automations").select("code, status, run_at, frequency, next_run_at").or("code.like.meeting_%,code.eq.shift_handover"),
    supabase.from("hq_shift_handovers").select("*").order("created_at", { ascending: false }).limit(30),
  ]);
  if (meetings.error) return <NeedsUpgrade T={T} />;
  const agentById = new Map((agents.data ?? []).map((a) => [a.id, a]));
  const autoBy = new Map((autos.data ?? []).map((a) => [a.code, a]));
  const list = meetings.data ?? [];
  const now = Date.parse(isoAgo(0));
  const live = list.filter((m) => m.status === "in_progress" && m.ended_at && Date.parse(m.ended_at) > now);
  const done = list.filter((m) => m.status !== "cancelled").length;
  const actions = list.reduce((n, m) => n + ((m.decisions as unknown[]) ?? []).length, 0);

  return (
    <div className="space-y-6">
      <PageHeader title={T("会议中心", "Meeting centre")}
        description={T("各部门 AI 员工按时间表自动开会：先从系统记录整理议题，没有议题就自动取消；每个决定都会变成任务中心的任务（不会重复）。全部用规则执行，不消耗 AI 费用。",
          "Department AI teams meet on a schedule. The agenda comes from real records; with nothing to discuss the meeting is cancelled. Every decision becomes a task (no duplicates). Rule-based, no AI cost.")} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={T("进行中", "In progress")} value={live.length} tone={live.length ? "positive" : undefined} />
        <Stat label={T("最近会议", "Recent meetings")} value={done} />
        <Stat label={T("产生的行动项", "Action items")} value={actions} />
        <Stat label={T("AI 费用", "AI cost")} value="RM 0" sub={T("规则模式", "Rule mode")} />
      </div>
      <SubNav active={`/hq/meetings?view=${view}`} items={[
        { href: "/hq/meetings?view=meetings", label: T("会议记录", "Meetings") },
        { href: "/hq/meetings?view=handover", label: T("交班记录", "Shift handovers") },
      ]} />

      {view === "meetings" ? (
        <>
          <Card>
            <CardHeader title={T("部门会议时间表", "Meeting schedule")} />
            <CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {KINDS.map((k) => {
                const a = autoBy.get(`meeting_${k}`);
                return (
                  <div key={k} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
                    <div className="min-w-0">
                      <p className="font-medium">{lbl(loc, MEETING_KIND, k)}</p>
                      <p className="text-xs text-muted">{a ? `${a.frequency === "weekly" ? T("每周一", "Mon") : T("每天", "Daily")} ${a.run_at.slice(0, 5)}` : "—"}
                        {a?.status === "enabled" && a.next_run_at ? ` · ${T("下次", "next")} ${formatDateTime(a.next_run_at)}` : a ? ` · ${T("未启用", "Not enabled")}` : ""}</p>
                    </div>
                    <CallMeetingButton kind={k} label={T("立即召开", "Call now")} />
                  </div>
                );
              })}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={T("会议记录", "Meetings")} />
            <Table>
              <thead><tr><Th>{T("会议", "Meeting")}</Th><Th className="hidden md:table-cell">{T("主持", "Chair")}</Th><Th className="hidden md:table-cell">{T("行动项", "Actions")}</Th><Th className="hidden lg:table-cell">{T("时间", "Time")}</Th><Th>{T("状态", "Status")}</Th></tr></thead>
              <tbody>
                {list.length === 0 && <EmptyRow colSpan={5}>{T("还没有会议。按上面的「立即召开」或等待时间表。", "No meetings yet. Use Call now or wait for the schedule.")}</EmptyRow>}
                {list.map((m) => (
                  <tr key={m.id} className="hover:bg-surface-2/50">
                    <Td><Link href={`/hq/meetings/${m.id}`} className="font-medium hover:text-gold">{m.title}</Link>
                      <span className="block text-[11px] text-muted">{m.ref_no}{m.cancel_reason ? ` · ${m.cancel_reason}` : ""}</span></Td>
                    <Td className="hidden md:table-cell"><AgentChip a={m.chair_agent_id ? agentById.get(m.chair_agent_id) : null} href={false} /></Td>
                    <Td className="hidden md:table-cell text-muted">{((m.decisions as unknown[]) ?? []).length}</Td>
                    <Td className="hidden lg:table-cell text-muted">{formatDateTime(m.started_at ?? m.created_at)}</Td>
                    <Td><Badge tone={meetingTone(m.status)}>{lbl(loc, MEETING_STATUS, m.status)}</Badge></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">{T("每天 00:00、08:00、16:00 自动交班：整理未完成任务、紧急事项、待批准和系统异常给下一班。早班交班有紧急事项时会通知 Founder。",
              "Automatic handover at 00:00, 08:00 and 16:00: open work, urgent items, approvals and system issues for the next shift. The Founder is notified on the morning handover when something is urgent.")}</p>
            <CallMeetingButton kind="handover" label={T("立即整理交班", "Hand over now")} />
          </div>
          {(handovers.data ?? []).length === 0 && <Card><CardBody className="text-sm text-muted">{T("还没有交班记录。", "No handovers yet.")}</CardBody></Card>}
          {(handovers.data ?? []).map((h) => (
            <Card key={h.id}>
              <CardHeader title={<span className="flex flex-wrap items-center gap-2">{h.title}<Badge tone="info">{lbl(loc, SHIFT_NAME, h.to_shift)}</Badge></span>}
                description={formatDateTime(h.created_at)} />
              <CardBody><p className="whitespace-pre-line text-sm leading-relaxed">{h.body}</p></CardBody>
            </Card>
          ))}
        </>
      )}
    </div>
  );
}

function NeedsUpgrade({ T }: { T: (zh: string, en: string) => string }) {
  return (
    <div className="mx-auto max-w-xl">
      <Card><CardBody className="space-y-3 text-sm">
        <p className="flex items-center gap-2 font-semibold"><Database className="size-4 text-gold" />{T("需要先升级数据库（Phase 3）", "Database upgrade needed (Phase 3)")}</p>
        <p className="text-muted">{T("请在 Supabase → SQL Editor 运行 supabase/deploy/upgrade_hq_phase3.sql（一次即可）。现有功能不受影响。", "Run supabase/deploy/upgrade_hq_phase3.sql once in Supabase → SQL Editor. Existing features are not affected.")}</p>
      </CardBody></Card>
    </div>
  );
}
