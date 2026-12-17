"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Gamepad2, LayoutList, Maximize2, MessagesSquare, Minus, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn, formatDateTime } from "@/lib/utils";
import { AGENT_STATE, agentStateTone, DEPT_MEETING, lbl, MEETING_KIND, PRIORITY, SHIFT, SHIFT_NAME, TASK_STATUS, taskTone, tx, type Loc } from "@/lib/hq/labels";
import { FLOORS, roomById, ROOMS, seatOf } from "@/lib/hq/office/map";
import { klHour, officeState, type OfficeAgent } from "@/lib/hq/office/state";
import { NovaBox } from "../nova-box";
import { ActivationButtons, AssignTaskButton } from "../agents/agent-actions";
import { getOfficeSnapshot } from "./actions";
import type { OfficeSnapshot } from "./snapshot";
import { CallMeetingButton } from "../meetings/meeting-actions";
import type { OfficeEngine, OfficeSelection } from "./engine";

const POLL_MS = 20_000;

export function OfficeClient({ loc, initial, isOwner }: { loc: Loc; initial: OfficeSnapshot; isOwner: boolean }) {
  const T = tx(loc);
  const [snap, setSnap] = useState(initial);
  const [mode, setMode] = useState<"game" | "list">("game");
  const [floor, setFloor] = useState(-1);
  const [sel, setSel] = useState<OfficeSelection>(null);
  const [room, setRoom] = useState<string | null>(null);
  const [hour, setHour] = useState(() => klHour(new Date(initial.at)));
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<OfficeEngine | null>(null);
  const snapRef = useRef(snap);

  useEffect(() => {
    const saved = localStorage.getItem("dk.office.mode");
    if (saved === "list") { const id = setTimeout(() => setMode("list"), 0); return () => clearTimeout(id); }
  }, []);
  const switchMode = (m: "game" | "list") => { setMode(m); localStorage.setItem("dk.office.mode", m); };

  // Live data: poll only while the tab is visible.
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      const r = await getOfficeSnapshot();
      if (!stop && r.ok && r.data) { setSnap(r.data); setHour(klHour()); }
    };
    const id = setInterval(tick, POLL_MS);
    const vis = () => { if (document.visibilityState === "visible") void tick(); };
    document.addEventListener("visibilitychange", vis);
    return () => { stop = true; clearInterval(id); document.removeEventListener("visibilitychange", vis); };
  }, []);

  // Game engine lives only while game mode is on (no rendering otherwise).
  useEffect(() => {
    if (mode !== "game" || !canvasRef.current) return;
    let engine: OfficeEngine | null = null;
    let cancelled = false;
    import("./engine").then(({ OfficeEngine }) => {
      if (cancelled || !canvasRef.current) return;
      const perf = window.matchMedia("(max-width: 768px), (pointer: coarse)").matches;
      engine = new OfficeEngine(canvasRef.current, {
        loc, perf,
        onSelect: (s) => setSel(s),
        onRoom: (r) => setRoom(r),
        labels: { offShift: T("下班", "Off shift"), notEnabled: T("未启用", "Not enabled"), paused: T("已暂停", "Paused"), you: T("你 · Founder", "You · Founder"), meeting: T("● 会议进行中", "● MEETING IN PROGRESS") },
      });
      engineRef.current = engine;
      engine.setFloor(floor);
      engine.setData(snapRef.current.agents, snapRef.current.events, klHour(), snapRef.current.security, snapRef.current.meetings);
    });
    return () => { cancelled = true; engine?.destroy(); engineRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, loc]);

  useEffect(() => {
    snapRef.current = snap;
    engineRef.current?.setData(snap.agents, snap.events, hour, snap.security, snap.meetings);
  }, [snap, hour]);
  useEffect(() => { engineRef.current?.setFloor(floor); }, [floor]);
  useEffect(() => { engineRef.current?.select(sel?.type === "agent" ? sel.id : sel?.type === "founder" ? "FOUNDER" : null); }, [sel]);

  const states = useMemo(() => new Map(snap.agents.map((a) => [a.id, officeState(a, hour)])), [snap.agents, hour]);
  const onFloor = (n: number) => snap.agents.filter((a) => seatOf(a.code)?.floor === n && states.get(a.id)?.presence === "present").length;
  const working = snap.agents.filter((a) => states.get(a.id)?.actual === "working").length;
  const present = snap.agents.filter((a) => !a.is_npc && states.get(a.id)?.presence === "present").length;
  const agent = sel?.type === "agent" ? snap.agents.find((a) => a.id === sel.id) : undefined;

  function openAgent(id: string) {
    setSel({ type: "agent", id });
    const f = seatOf(snap.agents.find((a) => a.id === id)?.code ?? "")?.floor;
    if (f !== undefined && mode === "game") { setFloor(f); setTimeout(() => engineRef.current?.focusAgent(id), 50); }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-border p-0.5">
          <button onClick={() => switchMode("game")} className={cn("inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs", mode === "game" ? "bg-gold-soft text-gold" : "text-muted")}><Gamepad2 className="size-3.5" />{T("游戏模式", "Game mode")}</button>
          <button onClick={() => switchMode("list")} className={cn("inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs", mode === "list" ? "bg-gold-soft text-gold" : "text-muted")}><LayoutList className="size-3.5" />{T("管理模式", "Management mode")}</button>
        </div>
        {mode === "game" && (
          <div className="inline-flex flex-wrap gap-1">
            <button onClick={() => { setFloor(-1); engineRef.current?.fit(); }} className={cn("rounded-full border px-3 py-1 text-xs", floor === -1 ? "border-gold bg-gold-soft text-gold" : "border-border text-muted hover:text-foreground")}>{T("全楼", "Whole tower")}</button>
            {FLOORS.map((f) => (
              <button key={f.n} onClick={() => { setFloor(f.n); setSel(null); }} className={cn("rounded-full border px-3 py-1 text-xs", floor === f.n ? "border-gold bg-gold-soft text-gold" : "border-border text-muted hover:text-foreground")}>
                {f.n === 0 ? "G" : `${f.n}F`} <span className="text-[10px] opacity-70">· {onFloor(f.n)}</span>
              </button>
            ))}
          </div>
        )}
        <div className="ml-auto flex items-center gap-2 text-xs text-muted">
          <span>{T(`在岗 ${present} · 工作中 ${working} · 待批准 ${snap.pendingApprovals}`, `Present ${present} · working ${working} · approvals ${snap.pendingApprovals}`)}</span>
          <span className="hidden sm:inline">· {T("马来西亚时间", "MY time")} {String(hour).padStart(2, "0")}:00</span>
        </div>
      </div>

      {mode === "game" ? (
        <div className="relative h-[calc(100dvh-230px)] min-h-[420px] overflow-hidden rounded-xl border border-border bg-surface-2">
          <canvas ref={canvasRef} className="block touch-none select-none" aria-label={T("虚拟办公室", "Virtual office")} />
          <div className="absolute left-3 top-3 max-w-[60%] rounded-lg bg-surface/90 px-3 py-2 text-xs shadow-sm backdrop-blur">
            <p className="font-semibold">{floor === -1 ? T("DK AI 总部大楼 · 全景", "DK AI HQ tower · overview") : loc === "zh" ? FLOORS.find((f) => f.n === floor)?.name_zh : FLOORS.find((f) => f.n === floor)?.name}</p>
            {snap.meetings.length > 0 && <Link href={snap.meetings.length === 1 ? `/hq/meetings/${snap.meetings[0].id}` : "/hq/meetings"} className="mt-0.5 flex items-center gap-1 truncate text-gold hover:underline"><MessagesSquare className="size-3 shrink-0" />{T("开会中：", "In session: ")}{snap.meetings.map((m) => lbl(loc, MEETING_KIND, m.kind)).join("、")} →</Link>}
            {snap.handover && <Link href="/hq/meetings?view=handover" className="mt-0.5 block truncate text-muted hover:text-gold">🔁 {T("最新交班：", "Latest handover: ")}{lbl(loc, SHIFT_NAME, snap.handover.to_shift)} · {snap.handover.title}</Link>}
            {room && <button className="mt-0.5 text-gold hover:underline" onClick={() => setSel({ type: "room", id: room })}>{T("你在：", "You are in: ")}{loc === "zh" ? roomById(room)?.name_zh : roomById(room)?.name} →</button>}
          </div>
          <div className={cn("absolute top-3 flex flex-col gap-1", sel ? "right-3 md:right-[400px]" : "right-3")}>
            <Button size="icon" variant="outline" className="size-8 bg-surface" onClick={() => engineRef.current?.zoomBy(1.2)} aria-label="Zoom in"><Plus /></Button>
            <Button size="icon" variant="outline" className="size-8 bg-surface" onClick={() => engineRef.current?.zoomBy(1 / 1.2)} aria-label="Zoom out"><Minus /></Button>
            <Button size="icon" variant="outline" className="size-8 bg-surface" onClick={() => engineRef.current?.fit()} aria-label="Fit"><Maximize2 /></Button>
          </div>
          <ActivityTicker loc={loc} snap={snap} onAgent={openAgent} />
          {sel && (
            <div className="absolute inset-x-0 bottom-0 max-h-[70%] overflow-y-auto rounded-t-xl border-t border-border bg-surface p-4 shadow-lg md:inset-x-auto md:bottom-3 md:right-3 md:top-14 md:max-h-none md:w-[380px] md:rounded-xl md:border">
              <button className="absolute right-3 top-3 text-muted hover:text-foreground" onClick={() => setSel(null)} aria-label="Close"><X className="size-4" /></button>
              {sel.type === "agent" && agent && <AgentPanel loc={loc} a={agent} snap={snap} hour={hour} isOwner={isOwner} />}
              {sel.type === "room" && <RoomPanel loc={loc} roomId={sel.id} snap={snap} hour={hour} onAgent={openAgent} />}
              {sel.type === "founder" && <FounderPanel loc={loc} snap={snap} />}
            </div>
          )}
        </div>
      ) : (
        <ManagementList loc={loc} snap={snap} hour={hour} onAgent={(id) => setSel({ type: "agent", id })} selected={agent} isOwner={isOwner} onClose={() => setSel(null)} />
      )}
      <p className="text-[11px] text-muted">
        {T("头上的状态图标、亮着的电脑屏幕、走进会议室开会及交接文件动作来自真实记录；走动、喝咖啡、玩滑梯、清洁、扫地机器人、巡逻属于画面模拟，不调用 AI、不产生费用。没有任务的员工显示待命。A/D 或 ←/→ 走动，在电梯前按 W/S 上下楼，在茶水间滑梯口按 S 或点击滑梯就会滑下去；点击地板走过去，点击房间上半部看房间资料，拖动平移，滚轮或双指缩放。",
          "Status icons, lit monitors, walking into the meeting room and document hand-offs come from real records; walking, coffee, the slide, cleaning, robot vacuums and patrols are visual simulation with no AI cost. Agents without tasks are on standby. A/D or ←/→ to walk, W/S at the elevator to change floors, S at a pantry slide entrance or click the slide to slide down; click the floor to walk, the upper part of a room for its details, drag to pan, scroll or pinch to zoom.")}
      </p>
    </div>
  );
}

function stateBadge(loc: Loc, actual: string, presence: string) {
  const T = tx(loc);
  if (presence === "off_shift") return <Badge>{T("下班（画面）", "Off shift (visual)")}</Badge>;
  return <Badge tone={agentStateTone(actual)}>{lbl(loc, AGENT_STATE, actual)}</Badge>;
}

function AgentPanel({ loc, a, snap, hour, isOwner }: { loc: Loc; a: OfficeAgent; snap: OfficeSnapshot; hour: number; isOwner: boolean }) {
  const T = tx(loc);
  const st = officeState(a, hour);
  const tasks = snap.tasks.filter((t) => t.assignee === a.id).slice(0, 6);
  const room = roomById(seatOf(a.code)?.room ?? "");
  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center gap-3 pr-6">
        <span className="inline-flex size-11 items-center justify-center rounded-full text-2xl" style={{ background: `${a.color}22`, boxShadow: `inset 0 0 0 1.5px ${a.color}66` }}>{a.avatar}</span>
        <div className="min-w-0">
          <p className="font-semibold">{a.name} <span className="font-mono text-[10px] text-muted">{a.code}</span></p>
          <p className="truncate text-xs text-muted">{loc === "zh" ? a.title_zh ?? a.title : a.title}</p>
          <p className="text-[11px] text-muted">{loc === "zh" ? room?.name_zh : room?.name} · {lbl(loc, SHIFT, a.work_shift)}</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-lg bg-surface-2/60 p-2"><p className="text-muted">{T("实际状态（真实记录）", "Actual state (records)")}</p><div className="mt-1">{a.is_npc ? <Badge>{T("NPC · 不用 AI", "NPC · no AI")}</Badge> : stateBadge(loc, st.actual, "present")}</div></div>
        <div className="rounded-lg bg-surface-2/60 p-2"><p className="text-muted">{T("画面状态", "Visual state")}</p><div className="mt-1">{st.presence === "present" ? <Badge tone="success">{T("在办公室", "In office")}</Badge> : st.presence === "off_shift" ? <Badge>{T("下班", "Off shift")}</Badge> : <Badge>{T("空座位", "Empty desk")}</Badge>}</div></div>
        <div className="rounded-lg bg-surface-2/60 p-2"><p className="text-muted">{T("今天完成", "Done today")}</p><p className="mt-1 font-semibold tabular">{a.doneToday}</p></div>
        <div className="rounded-lg bg-surface-2/60 p-2"><p className="text-muted">{T("本月 AI 费用", "AI cost (month)")}</p><p className="mt-1 font-semibold tabular">${a.aiCostMonth.toFixed(2)}</p></div>
      </div>
      {a.is_npc ? (
        <p className="text-xs text-muted">{T("这是虚拟办公室的装饰角色，只使用本地动画，不调用付费 AI。", "A decorative office role: local animation only, never calls a paid AI.")}{a.code === "AI-033" && (snap.security.ok ? T(" 安全状态：正常。", " Security: OK.") : T(` 安全状态：${snap.security.open} 项需要处理（来自真实系统检查）。`, ` Security: ${snap.security.open} open item(s) from real system checks.`))}</p>
      ) : (
        <>
          <div>
            <p className="mb-1 text-xs font-medium">{T("目前任务", "Current tasks")}</p>
            {tasks.length === 0 ? <p className="text-xs text-muted">{T("没有进行中的任务 · 待命（不会调用 AI）", "No open tasks · standby (no AI calls)")}</p> : (
              <ul className="space-y-1.5">
                {tasks.map((t) => (
                  <li key={t.id}><Link href={`/hq/tasks/${t.id}`} className="flex items-start gap-2 rounded-md p-1 hover:bg-surface-2/60">
                    <Badge tone={taskTone(t.status)}>{lbl(loc, TASK_STATUS, t.status)}</Badge>
                    <span className="min-w-0 flex-1 text-xs"><span className="line-clamp-2">{t.title}</span><span className="text-[10px] text-muted">{t.ref_no} · {lbl(loc, PRIORITY, t.priority)}</span></span>
                  </Link></li>
                ))}
              </ul>
            )}
          </div>
          {a.activation === "active" && <NovaBox loc={loc} agentName={a.name} />}
          <div className="flex flex-wrap gap-2">
            <AssignTaskButton loc={loc} agentId={a.id} divisions={snap.divisions.map((d) => ({ value: d.id, label: d.name }))} />
            <Button asChild size="sm" variant="outline"><Link href={`/hq/agents/${a.id}`}>{T("完整档案及 KPI", "Full profile & KPIs")}</Link></Button>
            {isOwner && <ActivationButtons loc={loc} id={a.id} activation={a.activation} />}
            {a.department && DEPT_MEETING[a.department] && <CallMeetingButton kind={DEPT_MEETING[a.department]} label={T(`召开${lbl(loc, MEETING_KIND, DEPT_MEETING[a.department])}`, `Call ${lbl(loc, MEETING_KIND, DEPT_MEETING[a.department])}`)} />}
          </div>
        </>
      )}
    </div>
  );
}

function RoomPanel({ loc, roomId, snap, hour, onAgent }: { loc: Loc; roomId: string; snap: OfficeSnapshot; hour: number; onAgent: (id: string) => void }) {
  const T = tx(loc);
  const r = roomById(roomId);
  if (!r) return null;
  const people = snap.agents.filter((a) => seatOf(a.code)?.room === r.id);
  const division = r.division ? snap.divisions.find((d) => d.code === r.division) : undefined;
  const ids = new Set(people.map((p) => p.id));
  const open = snap.tasks.filter((t) => t.assignee && ids.has(t.assignee));
  return (
    <div className="space-y-3 text-sm">
      <div className="pr-6">
        <p className="font-semibold">{loc === "zh" ? r.name_zh : r.name}</p>
        <p className="text-xs text-muted">{loc === "zh" ? FLOORS.find((f) => f.n === r.floor)?.name_zh : FLOORS.find((f) => f.n === r.floor)?.name}</p>
      </div>
      {r.note_zh && <p className="rounded-lg bg-surface-2/60 p-2 text-xs text-muted">{T(r.note_zh, "Department meetings run on a schedule (rule mode, no AI cost). Attendees walk in here during a meeting.")} <Link className="text-gold hover:underline" href="/hq/meetings">{T("会议中心 →", "Meeting centre →")}</Link></p>}
      {snap.meetings.filter((m) => m.room_code === r.id).map((m) => <Link key={m.id} href={`/hq/meetings/${m.id}`} className="block rounded-lg bg-info-soft p-2 text-xs text-info hover:underline">{T("正在开会：", "In session: ")}{m.title} →</Link>)}
      {r.kind === "founder" && <p className="text-xs text-muted">{T(`你的办公室。待批准事项：${snap.pendingApprovals}`, `Your office. Pending approvals: ${snap.pendingApprovals}`)} · <Link className="text-gold hover:underline" href="/hq/approvals">{T("审批中心", "Approval centre")}</Link> · <Link className="text-gold hover:underline" href="/hq">{T("CEO 指挥中心", "Command centre")}</Link></p>}
      {division && <p className="text-xs"><Link className="text-gold hover:underline" href={`/hq/divisions/${division.id}`}>{T(`查看 ${division.name} 业绩 →`, `${division.name} performance →`)}</Link></p>}
      {people.length > 0 && (
        <ul className="space-y-1">
          {people.map((a) => {
            const st = officeState(a, hour);
            return (
              <li key={a.id}><button className="flex w-full items-center gap-2 rounded-md p-1 text-left hover:bg-surface-2/60" onClick={() => onAgent(a.id)}>
                <span>{a.avatar}</span><span className="font-medium">{a.name}</span>
                <span className="truncate text-xs text-muted">{loc === "zh" ? a.title_zh ?? a.title : a.title}</span>
                <span className="ml-auto">{a.is_npc ? <Badge>NPC</Badge> : stateBadge(loc, st.actual, st.presence)}</span>
              </button></li>
            );
          })}
        </ul>
      )}
      {people.length > 0 && <p className="text-xs text-muted">{T(`这个部门的未完成任务：${open.length}`, `Open tasks here: ${open.length}`)} · <Link className="text-gold hover:underline" href="/hq/tasks">{T("任务中心", "Task centre")}</Link></p>}
    </div>
  );
}

function FounderPanel({ loc, snap }: { loc: Loc; snap: OfficeSnapshot }) {
  const T = tx(loc);
  return (
    <div className="space-y-3 text-sm">
      <p className="pr-6 font-semibold">👑 {T("你 · Founder / CEO", "You · Founder / CEO")}</p>
      <p className="text-xs text-muted">{T("用 WASD / 方向键或点击地板走动，切换楼层会搭电梯。点击任何员工可以交代工作。", "Move with WASD / arrows or click the floor; switching floors takes the elevator. Click any employee to give them work.")}</p>
      <div className="flex flex-wrap gap-2">
        <Button asChild size="sm" variant="gold"><Link href="/hq/approvals">{T(`审批（${snap.pendingApprovals}）`, `Approvals (${snap.pendingApprovals})`)}</Link></Button>
        <Button asChild size="sm" variant="outline"><Link href="/hq">{T("CEO 指挥中心", "Command centre")}</Link></Button>
        <Button asChild size="sm" variant="outline"><Link href="/hq/tasks">{T("任务中心", "Task centre")}</Link></Button>
      </div>
      <NovaBox loc={loc} />
    </div>
  );
}

function ActivityTicker({ loc, snap, onAgent }: { loc: Loc; snap: OfficeSnapshot; onAgent: (id: string) => void }) {
  const T = tx(loc);
  const name = new Map(snap.agents.map((a) => [a.id, a]));
  const items = snap.events.slice(0, 5);
  if (!items.length) return null;
  return (
    <div className="pointer-events-auto absolute bottom-3 left-3 hidden w-[340px] rounded-lg bg-surface/90 p-2 text-[11px] shadow-sm backdrop-blur lg:block">
      <p className="mb-1 font-semibold">{T("实时动态（真实任务记录）", "Live activity (real task log)")}</p>
      <ul className="space-y-0.5">
        {items.map((e) => {
          const who = e.actor ? name.get(e.actor) : undefined;
          return (
            <li key={e.id} className="truncate">
              <span className="text-muted">{formatDateTime(e.at).replace(/^.* (\d{2}:\d{2})$/, "$1")}</span>{" "}
              {who ? <button className="font-medium hover:text-gold" onClick={() => onAgent(who.id)}>{who.name}</button> : <span className="font-medium">{T("Founder / 系统", "Founder / system")}</span>}{" "}
              <span className="text-muted">{e.kind === "status" ? `→ ${lbl(loc, TASK_STATUS, e.to_status ?? "")}` : e.kind === "created" ? T("建立", "created") : e.kind === "assigned" ? T("分派", "assigned") : e.kind === "approval" ? T("审批", "approval") : T("留言", "comment")}</span>{" "}
              <Link href={`/hq/tasks/${e.task_id}`} className="hover:text-gold">{e.ref_no} {e.title}</Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ManagementList({ loc, snap, hour, onAgent, selected, isOwner, onClose }: { loc: Loc; snap: OfficeSnapshot; hour: number; onAgent: (id: string) => void; selected?: OfficeAgent; isOwner: boolean; onClose: () => void }) {
  const T = tx(loc);
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
      <div className="space-y-4">
        {FLOORS.map((f) => (
          <div key={f.n} className="rounded-xl border border-border bg-surface">
            <p className="border-b border-border px-4 py-2 text-sm font-semibold">{loc === "zh" ? f.name_zh : f.name}</p>
            <div className="divide-y divide-border">
              {ROOMS.filter((r) => r.floor === f.n && r.desks?.length).map((r) => (
                <div key={r.id} className="px-4 py-2">
                  <p className="text-xs text-muted">{loc === "zh" ? r.name_zh : r.name}</p>
                  <ul className="mt-1 space-y-1">
                    {snap.agents.filter((a) => seatOf(a.code)?.room === r.id).map((a) => {
                      const st = officeState(a, hour);
                      return (
                        <li key={a.id}><button onClick={() => onAgent(a.id)} className={cn("flex w-full items-center gap-2 rounded-md p-1 text-left text-sm hover:bg-surface-2/60", selected?.id === a.id && "bg-gold-soft")}>
                          <span>{a.avatar}</span><span className="w-20 shrink-0 font-medium">{a.name}</span>
                          <span className="min-w-0 flex-1 truncate text-xs text-muted">{a.current ? `${a.current.ref_no ?? ""} ${a.current.title}` : loc === "zh" ? a.title_zh ?? a.title : a.title}</span>
                          {a.is_npc ? <Badge>NPC</Badge> : stateBadge(loc, st.actual, st.presence)}
                        </button></li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="lg:sticky lg:top-4 lg:self-start">
        {selected ? (
          <div className="relative rounded-xl border border-border bg-surface p-4">
            <button className="absolute right-3 top-3 text-muted hover:text-foreground" onClick={onClose} aria-label="Close"><X className="size-4" /></button>
            <AgentPanel loc={loc} a={selected} snap={snap} hour={hour} isOwner={isOwner} />
          </div>
        ) : <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted">{T("点击员工查看工作及交代任务。", "Click an employee to see their work and assign tasks.")}</p>}
      </div>
    </div>
  );
}
