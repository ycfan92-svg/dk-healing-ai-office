/**
 * DK AI Headquarters — cutaway tower renderer (plain Canvas 2D, no game-engine dependency).
 * Side view of the whole building: four storeys + rooftop, a working elevator, an outdoor tube
 * slide, pantries, cleaners and robot vacuums. Business states come from real records (setData):
 * desks, lit monitors, meetings and hand-offs. Walking, coffee, cleaning and slide rides are local
 * visual simulation only and never call the server or any AI model.
 */
import {
  ELEV, FH, FLOOR_DEPTH, floorAtY, floorBase, floorTop, FLOORS, FOUNDER_SEAT, INTERIOR_W, meetingSeats, meetingTable, pantryOf, ROOF_Y,
  roomAt, roomById, ROOMS, SEATS, seatOf, SLAB, SLIDE, slideIndex, slidePath, WALL, WORLD, type Room,
} from "@/lib/hq/office/map";
import { officeState, stateIcon, workProp, type OfficeAgent, type Presence } from "@/lib/hq/office/state";

export type OfficeSelection = { type: "agent"; id: string } | { type: "room"; id: string } | { type: "founder" } | null;
export type EngineOptions = {
  loc: "zh" | "en";
  perf: boolean;
  onSelect: (s: OfficeSelection) => void;
  onRoom: (roomId: string | null) => void;
  labels: { offShift: string; notEnabled: string; paused: string; you: string; meeting: string };
};
export type EngineMeeting = { id: string; ref_no: string | null; kind: string; title: string; room_code: string | null; participants: string[] };
type EngineEvent = { id: string; kind: string; to_status: string | null; actor: string | null; assignee: string | null; auto_closed: boolean };

type Pose = "stand" | "walk" | "sit" | "hidden";
type Step =
  | { t: "walk"; x: number }
  | { t: "elev"; to: number }
  | { t: "slide"; to: number }
  | { t: "wait"; ms: number; icon?: string; carry?: string; pose?: Pose; mop?: boolean }
  | { t: "sit"; row?: "back" | "front" }
  | { t: "hide" }
  | { t: "call"; fn: () => void };

type Actor = {
  id: string; code: string; name: string; avatar: string; color: string; skin: string; hair: string;
  kind: "agent" | "npc" | "founder";
  department: string | null;
  floor: number; x: number; lane: number; dir: 1 | -1;
  pose: Pose; row: "back" | "front" | null;
  plan: Step[]; wait: number; target: number | null;
  actual: string; presence: Presence;
  mode: "desk" | "meeting" | "away";
  meetingRoom: string | null;
  busy: boolean;
  nextTrip: number; phase: number;
  carry?: string; mop?: boolean;
  temp?: { icon: string; until: number };
  inCar: boolean; elevTo: number | null;
  slide?: { s: number; end: number };
  meetSeat?: { x: number; row: "back" | "front" };
};

const SKIN = ["#f3d2b6", "#e8c1a0", "#d9a982", "#f5dcc8", "#c99872"];
const HAIR = ["#3b2a20", "#5a3a26", "#1f1f24", "#8a5a3a", "#b0835a", "#2d2d3a", "#6b4a8a"];
const hash = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const shade = (hex: string, f: number) => {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`;
};
const GOLD = "#c9a24a";
const BUSY_STATES = ["working", "reviewing", "waiting_approval", "waiting_data", "error"];
const ELEV_SPEED = 300; // px/s
const SLIDE_SPEED = 520;
const PATH = slidePath();
const SEG = PATH.slice(1).map((p, i) => Math.hypot(p.x - PATH[i].x, p.y - PATH[i].y));
const CUM = SEG.reduce<number[]>((a, d) => [...a, a[a.length - 1] + d], [0]);
const slideAt = (s: number) => {
  let i = 0;
  while (i < SEG.length - 1 && s > CUM[i + 1]) i++;
  const t = Math.max(0, Math.min(1, (s - CUM[i]) / SEG[i]));
  return { x: PATH[i].x + (PATH[i + 1].x - PATH[i].x) * t, y: PATH[i].y + (PATH[i + 1].y - PATH[i].y) * t, dir: (PATH[i + 1].x > PATH[i].x ? 1 : -1) as 1 | -1 };
};

function period(h: number) { return h >= 7 && h < 18 ? "day" : h >= 18 && h < 20 ? "dusk" : h >= 5 && h < 7 ? "dawn" : "night"; }
const SKY: Record<string, [string, string]> = { day: ["#8fc3ea", "#dff0fb"], dawn: ["#f6c9a8", "#fbe7d3"], dusk: ["#5d5a9a", "#f2a477"], night: ["#0d1630", "#24335c"] };

type Elevator = { y: number; floor: number; phase: "idle" | "moving" | "opening" | "open" | "closing"; t: number; door: number; riders: Actor[]; waiting: { a: Actor; from: number; to: number }[] };

export class OfficeEngine {
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private w = 0; private h = 0;
  private zoom = 0.5; private ox = 0; private oy = 0;
  private actors = new Map<string, Actor>();
  private raf = 0; private last = 0; private frameSkip = 0;
  private running = true;
  private seen = new Set<string>();
  private firstData = true;
  private hour = 12;
  private security = { ok: true, open: 0 };
  private meetings: EngineMeeting[] = [];
  private deskNotes = new Map<string, string>();
  private staticCache: { key: string; canvas: HTMLCanvasElement; scale: number } | null = null;
  private wantCacheAt = 0;
  private selected: string | null = null;
  private hoverId: string | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private drag: { x: number; y: number; ox: number; oy: number; moved: boolean; pinch?: number; zoom?: number } | null = null;
  private keys = new Set<string>();
  private currentRoom: string | null = null;
  private ro: ResizeObserver;
  private elev: Elevator = { y: floorTop(0), floor: 0, phase: "idle", t: 0, door: 0, riders: [], waiting: [] };
  // One robot vacuum per side of the elevator shaft on every floor (decorative).
  private vacuums = [3, 2, 1, 0].flatMap((f, i) => [
    { floor: f, x: 200 + i * 150, min: 30, max: ELEV.x0 - 20, dir: (i % 2 ? -1 : 1) as 1 | -1, pause: 0 },
    { floor: f, x: 1300 + i * 120, min: ELEV.x1 + 20, max: 1960, dir: (i % 2 ? 1 : -1) as 1 | -1, pause: 0 },
  ]);
  private wetSigns: { floor: number; x: number; until: number }[] = [];
  private clouds = Array.from({ length: 6 }, (_, i) => ({ x: -200 + i * 480 + (i * 137) % 200, y: 30 + ((i * 53) % 90), s: 0.6 + ((i * 7) % 5) / 6 }));
  private time = 0;

  constructor(private canvas: HTMLCanvasElement, private opt: EngineOptions) {
    this.ctx = canvas.getContext("2d")!;
    this.ro = new ResizeObserver(() => { this.resize(); });
    this.ro.observe(canvas.parentElement!);
    this.resize();
    this.fit();
    this.spawnFounder();
    canvas.addEventListener("pointerdown", this.onDown);
    canvas.addEventListener("pointermove", this.onMove);
    canvas.addEventListener("pointerup", this.onUp);
    canvas.addEventListener("pointercancel", this.onUp);
    canvas.addEventListener("pointerleave", this.onLeave);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    window.addEventListener("keydown", this.onKey);
    window.addEventListener("keyup", this.onKeyUp);
    document.addEventListener("visibilitychange", this.onVisibility);
    this.raf = requestAnimationFrame(this.loop);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.running = false;
    this.ro.disconnect();
    this.canvas.removeEventListener("pointerdown", this.onDown);
    this.canvas.removeEventListener("pointermove", this.onMove);
    this.canvas.removeEventListener("pointerup", this.onUp);
    this.canvas.removeEventListener("pointercancel", this.onUp);
    this.canvas.removeEventListener("pointerleave", this.onLeave);
    this.canvas.removeEventListener("wheel", this.onWheel);
    window.removeEventListener("keydown", this.onKey);
    window.removeEventListener("keyup", this.onKeyUp);
    document.removeEventListener("visibilitychange", this.onVisibility);
  }

  // ------------------------------------------------------------------ public API
  /** Focus the camera on a floor (-1 = whole building). */
  setFloor(n: number) {
    if (n < 0) return this.fit();
    const z = Math.max(0.45, Math.min(1.5, Math.min(this.h / (FH * 2.2), this.w / 1150)));
    const f = this.actors.get("FOUNDER");
    const cx = f && f.floor === n && !f.inCar ? f.x : 1000;
    this.zoom = z;
    this.center(cx, floorTop(n) + FH / 2);
  }
  zoomBy(f: number) { this.zoomAt(this.w / 2, this.h / 2, f); }
  fit() {
    const ww = WORLD.x1 - WORLD.x0, wh = WORLD.y1 - WORLD.y0;
    this.zoom = Math.max(0.12, Math.min(this.w / ww, this.h / wh) * 0.98);
    this.center((WORLD.x0 + WORLD.x1) / 2, (WORLD.y0 + WORLD.y1) / 2);
  }
  select(id: string | null) { this.selected = id; }
  focusAgent(id: string) {
    const a = this.actors.get(id);
    if (!a || a.pose === "hidden") return;
    this.zoom = Math.max(this.zoom, Math.min(1.6, this.h / (FH * 1.6)));
    this.center(a.x, floorTop(a.floor) + FH / 2);
  }
  agentFloor(id: string) { const a = this.actors.get(id); return a ? (a.pose === "hidden" ? seatOf(a.code)?.floor ?? null : a.floor) : null; }

  setData(agents: OfficeAgent[], events: EngineEvent[], hour: number, security: { ok: boolean; open: number }, meetings: EngineMeeting[] = []) {
    if (period(hour) !== period(this.hour)) this.staticCache = null;
    this.hour = hour;
    this.security = security;
    this.meetings = meetings.filter((m) => m.room_code && roomById(m.room_code));
    const inMeeting = new Map<string, string>();
    for (const m of this.meetings) for (const p of m.participants) if (!inMeeting.has(p)) inMeeting.set(p, m.room_code!);
    const notes = new Map<string, string>();
    const now = performance.now();

    for (const ag of agents) {
      const seat = seatOf(ag.code);
      if (!seat) continue;
      const st = officeState(ag, hour);
      const meetingRoom = st.presence === "present" ? inMeeting.get(ag.id) ?? null : null;
      let a = this.actors.get(ag.id);
      if (!a) {
        const h = hash(ag.code);
        a = {
          id: ag.id, code: ag.code, name: ag.name, avatar: ag.avatar, color: ag.color, skin: SKIN[h % SKIN.length], hair: HAIR[(h >> 3) % HAIR.length],
          kind: ag.is_npc ? "npc" : "agent", department: ag.department,
          floor: seat.floor, x: seat.x, lane: 0, dir: 1, pose: st.presence === "present" ? "sit" : "hidden", row: null,
          plan: [], wait: 0, target: null, actual: st.actual, presence: st.presence, mode: "desk", meetingRoom: null, busy: false,
          nextTrip: now + 8000 + Math.random() * 50000, phase: Math.random() * 6, inCar: false, elevTo: null,
        };
        this.actors.set(ag.id, a);
        if (meetingRoom) this.placeInMeeting(a, meetingRoom, true);
      } else {
        const was = a.presence, wasMeeting = a.meetingRoom;
        a.name = ag.name; a.color = ag.color; a.avatar = ag.avatar; a.actual = st.actual; a.presence = st.presence; a.department = ag.department;
        if (was !== st.presence) {
          if (st.presence === "present") this.arrive(a); else this.leave(a);
        } else if (meetingRoom !== wasMeeting) {
          if (meetingRoom) this.placeInMeeting(a, meetingRoom, false);
          else { a.meetingRoom = null; a.meetSeat = undefined; a.mode = "desk"; a.temp = { icon: "✅", until: now + 3000 }; this.goDesk(a); }
        } else if (BUSY_STATES.includes(st.actual) && a.busy && a.mode === "away" && !a.inCar && !a.slide) this.goDesk(a);
      }
      if (st.presence !== "present") notes.set(seat.code, `${ag.name} · ${st.presence === "off_shift" ? this.opt.labels.offShift : ag.activation === "paused" ? this.opt.labels.paused : this.opt.labels.notEnabled}`);
    }
    this.deskNotes = notes;

    // Real task events → visual hand-offs (only events that arrive while the office is open).
    for (const e of [...events].reverse()) {
      if (this.seen.has(e.id)) continue;
      this.seen.add(e.id);
      if (this.firstData) continue;
      if ((e.kind === "created" || e.kind === "assigned") && e.actor && e.assignee && e.actor !== e.assignee) this.deliver(e.actor, e.assignee);
      if (e.kind === "status" && e.to_status === "completed" && !e.auto_closed && e.assignee) {
        const c = this.actors.get(e.assignee);
        if (c && c.pose !== "hidden") c.temp = { icon: "🎉", until: now + 4000 };
      }
    }
    this.firstData = false;
  }

  // ------------------------------------------------------------------ behaviour
  private spawnFounder() {
    this.actors.set("FOUNDER", {
      id: "FOUNDER", code: "FOUNDER", name: this.opt.labels.you, avatar: "👑", color: GOLD, skin: SKIN[0], hair: HAIR[2], kind: "founder", department: null,
      floor: FOUNDER_SEAT.floor, x: FOUNDER_SEAT.x, lane: 0, dir: 1, pose: "sit", row: null, plan: [], wait: 0, target: null,
      actual: "founder", presence: "present", mode: "desk", meetingRoom: null, busy: false, nextTrip: Infinity, phase: 0, inCar: false, elevTo: null,
    });
  }

  /** Steps from the actor's current floor to (floor, x): elevator, or sometimes the slide when going down. */
  private route(a: Actor, floor: number, x: number, allowSlide = a.kind !== "founder"): Step[] {
    if (a.floor === floor) return [{ t: "walk", x }];
    if (allowSlide && floor < a.floor && Math.random() < 0.5) return [{ t: "walk", x: SLIDE.door }, { t: "slide", to: floor }, { t: "walk", x }];
    return [{ t: "walk", x: ELEV.cx }, { t: "elev", to: floor }, { t: "walk", x }];
  }
  private reset(a: Actor, plan: Step[]) {
    if (a.inCar || a.slide) { a.plan = plan; return; } // finish the ride first
    this.elev.waiting = this.elev.waiting.filter((w) => w.a !== a);
    a.plan = plan; a.target = null; a.wait = 0; a.row = null;
    if (a.pose === "sit") a.pose = "stand";
  }
  private goDesk(a: Actor) {
    const seat = seatOf(a.code);
    if (!seat) return;
    a.mode = "desk"; a.busy = true; a.carry = undefined; a.mop = false;
    this.reset(a, [...this.route(a, seat.floor, seat.x), { t: "sit" }, { t: "call", fn: () => { a.busy = false; } }]);
  }
  private seatFor(roomId: string, a: Actor) {
    const r = roomById(roomId)!;
    const taken = new Set([...this.actors.values()].filter((o) => o !== a && o.meetingRoom === roomId && o.meetSeat).map((o) => `${o.meetSeat!.x}:${o.meetSeat!.row}`));
    const seats = meetingSeats(r);
    return seats.find((s) => !taken.has(`${s.x}:${s.row}`)) ?? seats[hash(a.code) % seats.length];
  }
  private placeInMeeting(a: Actor, roomId: string, instant: boolean) {
    const r = roomById(roomId)!;
    a.meetingRoom = roomId; a.mode = "meeting"; a.busy = true;
    const s = this.seatFor(roomId, a);
    a.meetSeat = s;
    if (instant) { a.floor = r.floor; a.x = s.x; a.pose = "sit"; a.row = s.row; a.plan = []; return; }
    a.temp = { icon: "🗣️", until: performance.now() + 3000 };
    this.reset(a, [...this.route(a, r.floor, s.x), { t: "sit", row: s.row }]);
  }
  private arrive(a: Actor) {
    a.floor = 0; a.x = -10; a.pose = "walk"; a.dir = 1;
    a.temp = { icon: "👋", until: performance.now() + 2500 };
    this.goDesk(a);
  }
  private leave(a: Actor) {
    a.busy = true; a.mode = "away"; a.meetingRoom = null; a.meetSeat = undefined;
    this.reset(a, [...this.route(a, 0, -10, false), { t: "hide" }]);
  }
  private deliver(fromId: string, toId: string) {
    const a = this.actors.get(fromId), b = this.actors.get(toId);
    if (!a || !b || a.kind !== "agent" || a.pose === "hidden" || a.mode === "meeting" || b.pose === "hidden") return;
    const bSeat = seatOf(b.code); if (!bSeat) return;
    const back = seatOf(a.code)!;
    const tx = bSeat.x + (bSeat.x > 60 ? -34 : 34);
    a.mode = "away"; a.busy = true;
    this.reset(a, [...this.route(a, bSeat.floor, tx, false), { t: "wait", ms: 2600, icon: "📄", carry: "📄", pose: "stand" }]);
    a.carry = "📄";
    a.plan.push({ t: "call", fn: () => { a.carry = undefined; a.floor = bSeat.floor; } });
    a.plan.push(...this.routeFrom(bSeat.floor, back.floor, back.x), { t: "sit" }, { t: "call", fn: () => { a.busy = false; a.mode = "desk"; } });
    b.temp = { icon: "📥", until: performance.now() + 9000 };
  }
  private routeFrom(from: number, to: number, x: number): Step[] {
    if (from === to) return [{ t: "walk", x }];
    if (to < from && Math.random() < 0.5) return [{ t: "walk", x: SLIDE.door }, { t: "slide", to }, { t: "walk", x }];
    return [{ t: "walk", x: ELEV.cx }, { t: "elev", to }, { t: "walk", x }];
  }

  private think(a: Actor, now: number) {
    if (a.kind === "founder" || a.plan.length || a.wait > 0 || a.inCar || a.slide || a.pose === "hidden" || a.mode === "meeting") return;
    if (a.busy) { a.busy = false; }
    if (now < a.nextTrip) return;
    const seat = seatOf(a.code);
    if (!seat) return;
    if (a.kind === "npc") return this.npcRoutine(a, now);
    a.nextTrip = now + 40000 + Math.random() * 80000;
    if (a.actual !== "standby") return; // real work: stay at the desk
    const roll = Math.random();
    const done: Step = { t: "call", fn: () => { a.busy = false; a.mode = "desk"; } };
    a.mode = "away"; a.busy = true;
    if (roll < 0.55) { // pantry on own floor
      const p = pantryOf(seat.floor);
      this.reset(a, [{ t: "walk", x: p.x0 + 40 + Math.random() * 70 }, { t: "wait", ms: 6000 + Math.random() * 5000, icon: "☕", carry: "☕", pose: "stand" }, { t: "walk", x: seat.x }, { t: "sit" }, done]);
    } else if (roll < 0.8 && seat.floor > 0) { // coffee at the G cafe — often via the slide
      const back = this.routeFrom(0, seat.floor, seat.x);
      this.reset(a, [...this.route(a, 0, 1120 + Math.random() * 180), { t: "wait", ms: 7000, icon: "☕", carry: "☕", pose: "stand" }, ...back, { t: "sit" }, done]);
    } else { // stretch in the lounge / garden
      const r = ROOMS.find((x) => x.floor === seat.floor && (x.kind === "lounge" || x.kind === "garden")) ?? pantryOf(seat.floor);
      this.reset(a, [{ t: "walk", x: r.x0 + 30 + Math.random() * (r.x1 - r.x0 - 60) }, { t: "wait", ms: 5000, icon: "🙆", pose: "stand" }, { t: "walk", x: seat.x }, { t: "sit" }, done]);
    }
  }

  private npcRoutine(a: Actor, now: number) {
    const seat = seatOf(a.code)!;
    const done: Step = { t: "call", fn: () => { a.busy = false; } };
    a.busy = true;
    if (a.code === "AI-032") { // BUBBLE — cleaner: mops a few spots on another floor, then moves on
      a.nextTrip = now + 2000;
      const target = (a.floor + 3) % 4;
      const steps: Step[] = [...this.route(a, target, 100 + Math.random() * 1800, true)];
      const spots = [0, 1, 2].map(() => 40 + Math.random() * (INTERIOR_W - 80)).filter((x) => x < ELEV.x0 - 20 || x > ELEV.x1 + 20).sort((p, q) => p - q);
      for (const x of spots) steps.push({ t: "walk", x }, { t: "call", fn: () => this.wetSigns.push({ floor: target, x: x + 26, until: performance.now() + 9000 }) }, { t: "wait", ms: 4500, icon: "✨", pose: "stand", mop: true });
      a.mop = true;
      this.reset(a, [...steps, done]);
    } else if (a.code === "AI-033") { // GUARDIAN — patrols G, sometimes checks another floor
      a.nextTrip = now + 15000;
      const f = Math.random() < 0.3 ? 1 + Math.floor(Math.random() * 3) : 0;
      const pts = [60, 900, 1500, 400];
      this.reset(a, [...this.route(a, f, pts[0], false), ...pts.flatMap((x): Step[] => [{ t: "walk", x }, { t: "wait", ms: 2200, icon: f === 0 && !this.security.ok ? "⚠️" : "🔦", pose: "stand" }]),
        ...this.routeFrom(f, 0, seat.x), { t: "sit" }, done]);
    } else if (a.code === "AI-031") { // COCO — barista serves a table
      a.nextTrip = now + 20000 + Math.random() * 20000;
      this.reset(a, [{ t: "walk", x: 1200 + Math.random() * 120 }, { t: "wait", ms: 2500, icon: "☕", carry: "☕", pose: "stand" }, { t: "walk", x: seat.x }, { t: "sit" }, done]);
    } else { // MOCHI — greets visitors
      a.nextTrip = now + 30000;
      this.reset(a, [{ t: "wait", ms: 2500, icon: "👋", pose: "sit" }, done]);
    }
  }

  private update(a: Actor, dt: number, now: number) {
    if (a.temp && now > a.temp.until) a.temp = undefined;
    if (a.inCar) return;
    if (a.slide) {
      a.slide.s += (SLIDE_SPEED * dt) / 1000;
      if (a.slide.s >= a.slide.end) { a.slide = undefined; a.x = SLIDE.door; a.pose = "stand"; a.temp = { icon: "😆", until: now + 1500 }; }
      return;
    }
    if (a.target !== null && a.pose === "walk") {
      const speed = (a.kind === "founder" ? 130 : 85) * dt / 1000;
      const d = a.target - a.x;
      a.dir = d >= 0 ? 1 : -1;
      if (Math.abs(d) <= speed) { a.x = a.target; a.target = null; a.pose = "stand"; if (a.kind === "founder") this.checkRoom(); }
      else a.x += Math.sign(d) * speed;
      return;
    }
    if (a.wait > 0) { a.wait -= dt; return; }
    // waiting for the elevator
    if (this.elev.waiting.some((w) => w.a === a)) return;
    const s = a.plan.shift();
    if (!s) { if (a.pose === "walk") a.pose = "stand"; return; }
    switch (s.t) {
      case "walk": a.target = Math.max(-40, Math.min(INTERIOR_W - 10, s.x)); a.pose = "walk"; a.row = null; break;
      case "elev": a.pose = "stand"; a.dir = 1; a.elevTo = s.to; this.elev.waiting.push({ a, from: a.floor, to: s.to }); break;
      case "slide": {
        const from = slideIndex(a.floor), to = slideIndex(s.to);
        a.slide = { s: CUM[from], end: CUM[to] }; a.floor = s.to; a.pose = "stand";
        break;
      }
      case "wait":
        a.wait = s.ms; a.pose = s.pose ?? "stand";
        if (s.icon) a.temp = { icon: s.icon, until: now + s.ms };
        if (s.carry) a.carry = s.carry;
        if (s.mop) a.mop = true;
        break;
      case "sit": a.pose = "sit"; a.row = s.row ?? null; a.lane = 0; if (a.mode === "desk" || a.kind === "founder") a.carry = undefined; break;
      case "hide": a.pose = "hidden"; a.busy = false; { const seat = seatOf(a.code); if (seat) { a.floor = seat.floor; a.x = seat.x; } } break;
      case "call": s.fn(); break;
    }
  }

  private updateElevator(dt: number) {
    const e = this.elev;
    const stopY = (n: number) => floorTop(n);
    if (e.phase === "idle" || e.phase === "moving") {
      const next = e.riders.length ? e.riders[0].elevTo! : e.waiting.length ? e.waiting[0].from : null;
      if (next === null) { e.phase = "idle"; return; }
      const ty = stopY(next);
      const d = ty - e.y, step = (ELEV_SPEED * dt) / 1000;
      if (Math.abs(d) <= step) { e.y = ty; e.floor = next; e.phase = "opening"; e.t = 0; }
      else { e.y += Math.sign(d) * step; e.phase = "moving"; e.floor = Math.round(3 - (e.y - floorTop(3)) / FH); }
      return;
    }
    e.t += dt;
    if (e.phase === "opening") { e.door = Math.min(1, e.t / 350); if (e.t >= 350) { e.phase = "open"; e.t = 0; this.exchange(); } }
    else if (e.phase === "open") { if (e.t >= 700) { e.phase = "closing"; e.t = 0; } }
    else if (e.phase === "closing") { e.door = Math.max(0, 1 - e.t / 350); if (e.t >= 350) { e.phase = "idle"; e.t = 0; } }
  }
  private exchange() {
    const e = this.elev;
    for (const r of e.riders.filter((r) => r.elevTo === e.floor)) { r.inCar = false; r.floor = e.floor; r.x = ELEV.cx; r.elevTo = null; r.pose = "stand"; if (r.kind === "founder") this.checkRoom(); }
    e.riders = e.riders.filter((r) => r.inCar);
    for (const w of e.waiting.filter((w) => w.from === e.floor)) { w.a.inCar = true; e.riders.push(w.a); }
    e.waiting = e.waiting.filter((w) => w.from !== e.floor);
  }

  private checkRoom() {
    const f = this.actors.get("FOUNDER")!;
    const r = roomAt(f.floor, f.x);
    if (r?.id !== this.currentRoom) { this.currentRoom = r?.id ?? null; this.opt.onRoom(this.currentRoom); }
  }

  private founderKeys() {
    const f = this.actors.get("FOUNDER")!;
    if (f.inCar || f.slide || this.elev.waiting.some((w) => w.a === f)) return;
    const left = this.keys.has("arrowleft") || this.keys.has("a"), right = this.keys.has("arrowright") || this.keys.has("d");
    if (left || right) { f.plan = []; f.wait = 0; f.target = f.x + (right ? 40 : -40); f.pose = "walk"; }
  }
  private founderTo(floor: number, x: number, viaSlide = false) {
    const f = this.actors.get("FOUNDER")!;
    if (f.inCar || f.slide) return;
    this.elev.waiting = this.elev.waiting.filter((w) => w.a !== f);
    f.wait = 0; f.target = null;
    if (viaSlide && floor < f.floor) f.plan = [{ t: "walk", x: SLIDE.door }, { t: "slide", to: floor }, { t: "walk", x }];
    else f.plan = this.route(f, floor, x, false);
    if (f.pose === "sit") f.pose = "stand";
  }

  // ------------------------------------------------------------------ loop
  private loop = (t: number) => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.loop);
    if (document.visibilityState !== "visible") { this.last = t; return; }
    if (this.opt.perf && (this.frameSkip = (this.frameSkip + 1) % 2) === 1) return; // ~30 fps on phones
    const dt = Math.min(80, this.last ? t - this.last : 16);
    this.last = t; this.time = t;
    this.founderKeys();
    this.updateElevator(dt);
    for (const a of this.actors.values()) { this.think(a, t); this.update(a, dt, t); }
    for (const v of this.vacuums) {
      if (v.pause > 0) { v.pause -= dt; continue; }
      v.x += v.dir * 0.03 * dt;
      if (v.x > v.max || v.x < v.min) { v.dir = (v.x > v.max ? -1 : 1) as 1 | -1; v.pause = 1500 + Math.random() * 3000; v.x = Math.max(v.min, Math.min(v.max, v.x)); }
    }
    this.wetSigns = this.wetSigns.filter((s) => s.until > t);
    for (const c of this.clouds) { c.x += 0.006 * dt * c.s; if (c.x > WORLD.x1 + 200) c.x = WORLD.x0 - 300; }
    this.draw();
  };

  // ------------------------------------------------------------------ camera & input
  private resize() {
    const p = this.canvas.parentElement!;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const cx = this.w ? this.toWorld(this.w / 2, this.h / 2) : null;
    this.w = p.clientWidth; this.h = p.clientHeight;
    this.canvas.width = Math.round(this.w * this.dpr); this.canvas.height = Math.round(this.h * this.dpr);
    this.canvas.style.width = `${this.w}px`; this.canvas.style.height = `${this.h}px`;
    if (cx) this.center(cx.x, cx.y);
  }
  private center(x: number, y: number) { this.ox = this.w / 2 - x * this.zoom; this.oy = this.h / 2 - y * this.zoom; this.clampCam(); }
  private clampCam() {
    const minX = this.w - WORLD.x1 * this.zoom, maxX = -WORLD.x0 * this.zoom, minY = this.h - WORLD.y1 * this.zoom, maxY = -WORLD.y0 * this.zoom;
    this.ox = minX > maxX ? (minX + maxX) / 2 : Math.max(minX, Math.min(maxX, this.ox));
    this.oy = minY > maxY ? (minY + maxY) / 2 : Math.max(minY, Math.min(maxY, this.oy));
  }
  private toWorld(sx: number, sy: number) { return { x: (sx - this.ox) / this.zoom, y: (sy - this.oy) / this.zoom }; }
  private zoomAt(sx: number, sy: number, f: number) {
    const wp = this.toWorld(sx, sy);
    this.zoom = Math.max(0.12, Math.min(3, this.zoom * f));
    this.ox = sx - wp.x * this.zoom; this.oy = sy - wp.y * this.zoom;
    this.clampCam();
    this.wantCacheAt = performance.now() + 250;
  }
  private local(e: PointerEvent | WheelEvent) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  private onDown = (e: PointerEvent) => {
    this.canvas.setPointerCapture(e.pointerId);
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.drag = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, ox: this.ox, oy: this.oy, moved: true, pinch: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.zoom };
    } else this.drag = { x: p.x, y: p.y, ox: this.ox, oy: this.oy, moved: false };
  };
  private onMove = (e: PointerEvent) => {
    const p = this.local(e);
    if (!this.pointers.has(e.pointerId)) { this.hoverId = this.hit(p.x, p.y)?.id ?? null; this.canvas.style.cursor = this.hoverId ? "pointer" : "default"; return; }
    this.pointers.set(e.pointerId, p);
    if (!this.drag) return;
    if (this.drag.pinch && this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const target = Math.max(0.12, Math.min(3, this.drag.zoom! * (d / this.drag.pinch)));
      this.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, target / this.zoom);
      return;
    }
    const dx = p.x - this.drag.x, dy = p.y - this.drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 6) this.drag.moved = true;
    if (this.drag.moved) { this.ox = this.drag.ox + dx; this.oy = this.drag.oy + dy; this.clampCam(); }
  };
  private onUp = (e: PointerEvent) => {
    const p = this.local(e);
    this.pointers.delete(e.pointerId);
    const d = this.drag;
    if (this.pointers.size === 0) this.drag = null;
    if (!d || d.moved || d.pinch) return;
    this.click(p.x, p.y);
  };
  private onLeave = () => { if (!this.pointers.size) this.hoverId = null; };
  private onWheel = (e: WheelEvent) => { e.preventDefault(); const p = this.local(e); this.zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015)); };
  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    const k = e.key.toLowerCase();
    if (["arrowleft", "arrowright", "a", "d"].includes(k)) { this.keys.add(k); e.preventDefault(); }
    if (["arrowup", "arrowdown", "w", "s"].includes(k)) {
      e.preventDefault();
      const f = this.actors.get("FOUNDER")!;
      const up = k === "arrowup" || k === "w";
      const to = f.floor + (up ? 1 : -1);
      if (to < 0 || to > 3 || f.inCar || f.slide) return;
      if (Math.abs(f.x - ELEV.cx) < 50) this.founderTo(to, ELEV.cx + 50);
      else if (!up && Math.abs(f.x - SLIDE.door) < 60) this.founderTo(to, SLIDE.door - 60, true);
    }
  };
  private onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.key.toLowerCase()); };
  private onVisibility = () => { this.last = 0; };

  private hit(sx: number, sy: number) {
    const p = this.toWorld(sx, sy);
    let best: Actor | null = null;
    for (const a of this.actors.values()) {
      if (a.pose === "hidden" || a.inCar) continue;
      const pos = this.posOf(a);
      if (Math.abs(p.x - pos.x) < 14 && p.y < pos.y + 4 && p.y > pos.y - 52) best = a;
    }
    return best;
  }
  private click(sx: number, sy: number) {
    const a = this.hit(sx, sy);
    if (a) { this.opt.onSelect(a.kind === "founder" ? { type: "founder" } : { type: "agent", id: a.id }); return; }
    const p = this.toWorld(sx, sy);
    // The slide tube: ride it down to G.
    if (p.x > INTERIOR_W + WALL && p.x < SLIDE.xR + 40 && p.y > floorTop(3) && p.y < floorBase(0)) { const f = this.actors.get("FOUNDER")!; if (f.floor > 0) this.founderTo(0, 1880, true); return; }
    const floor = floorAtY(p.y);
    if (floor === null || p.x < 0 || p.x > INTERIOR_W) { this.opt.onSelect(null); return; }
    const r = roomAt(floor, p.x);
    if (r && p.y < floorBase(floor) - 70) { this.opt.onSelect({ type: "room", id: r.id }); return; }
    this.founderTo(floor, Math.max(10, Math.min(INTERIOR_W - 10, p.x)));
  }

  // ------------------------------------------------------------------ drawing
  private posOf(a: Actor) {
    if (a.slide) { const s = slideAt(a.slide.s); return { x: s.x, y: s.y - 2, dir: s.dir }; }
    if (a.inCar) return { x: ELEV.cx + ((this.elev.riders.indexOf(a) % 3) - 1) * 16, y: this.elev.y + FH - SLAB - 6, dir: 1 as const };
    const base = floorBase(a.floor);
    const y = a.pose === "sit" ? (a.row === "front" ? base - 4 : a.row === "back" ? base - 16 : base - 12) : base - 8 + a.lane;
    return { x: a.x, y, dir: a.dir };
  }

  private draw() {
    const c = this.ctx;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // sky
    const [s0, s1] = SKY[period(this.hour)];
    const g = c.createLinearGradient(0, 0, 0, this.h);
    g.addColorStop(0, s0); g.addColorStop(1, s1);
    c.fillStyle = g; c.fillRect(0, 0, this.w, this.h);
    c.setTransform(this.dpr * this.zoom, 0, 0, this.dpr * this.zoom, this.dpr * this.ox, this.dpr * this.oy);
    const night = period(this.hour) === "night";
    if (night) { c.fillStyle = "#fff"; for (let i = 0; i < 40; i++) { const x = WORLD.x0 + ((i * 677) % (WORLD.x1 - WORLD.x0)), y = (i * 131) % 260; c.globalAlpha = 0.4 + 0.4 * Math.sin(this.time / 700 + i); c.fillRect(x, y, 2, 2); } c.globalAlpha = 1; }
    else for (const cl of this.clouds) this.cloud(cl.x, cl.y, cl.s);

    this.drawStatic();
    this.drawElevator();
    const now = this.time;
    // per-floor dynamic layers
    for (const f of FLOORS) {
      const n = f.n;
      const here = [...this.actors.values()].filter((a) => a.floor === n && a.pose !== "hidden" && !a.inCar && !a.slide);
      // seated agents behind desks
      for (const a of here.filter((a) => a.pose === "sit" && a.row !== "front")) this.person(a, now);
      this.foreground(n, here);
      for (const v of this.vacuums.filter((v) => v.floor === n)) this.vacuum(v.x, floorBase(n) - 6, v.pause > 0);
      for (const s of this.wetSigns.filter((s) => s.floor === n)) this.wetSign(s.x, floorBase(n) - 4);
      for (const a of here.filter((a) => a.pose === "sit" && a.row === "front")) this.person(a, now);
      for (const a of here.filter((a) => a.pose !== "sit").sort((p, q) => p.lane - q.lane)) this.person(a, now);
      if (night) this.nightDim(n, here);
    }
    this.drawSlideFront();
    for (const a of this.actors.values()) if (a.slide) this.person(a, now);
    // labels on top
    for (const a of this.actors.values()) if (a.pose !== "hidden" && !a.inCar) this.label(a, now);
    this.drawMeetingBanners();
  }

  private cloud(x: number, y: number, s: number) {
    const c = this.ctx;
    c.fillStyle = "rgba(255,255,255,0.85)";
    c.beginPath(); c.ellipse(x, y, 60 * s, 18 * s, 0, 0, Math.PI * 2); c.ellipse(x + 30 * s, y - 12 * s, 34 * s, 18 * s, 0, 0, Math.PI * 2); c.ellipse(x - 28 * s, y - 6 * s, 26 * s, 14 * s, 0, 0, Math.PI * 2); c.fill();
  }

  private drawStatic() {
    const key = `${period(this.hour)}|${[...this.deskNotes.entries()].join(";")}`;
    const want = Math.max(0.5, Math.min(this.opt.perf ? 1 : 2, Math.round(this.zoom * this.dpr * 4) / 4));
    const ww = WORLD.x1 - WORLD.x0, wh = WORLD.y1 - WORLD.y0;
    const scale = Math.min(want, Math.sqrt(12e6 / (ww * wh)));
    if (!this.staticCache || this.staticCache.key !== key || (Math.abs(this.staticCache.scale - scale) > 0.2 && performance.now() > this.wantCacheAt)) {
      const cv = this.staticCache?.canvas ?? document.createElement("canvas");
      cv.width = Math.ceil(ww * scale); cv.height = Math.ceil(wh * scale);
      const sc = cv.getContext("2d")!;
      sc.setTransform(scale, 0, 0, scale, -WORLD.x0 * scale, -WORLD.y0 * scale);
      const real = this.ctx;
      this.ctx = sc;
      this.paintBuilding();
      this.ctx = real;
      this.staticCache = { key, canvas: cv, scale };
    }
    this.ctx.drawImage(this.staticCache.canvas, WORLD.x0, WORLD.y0, ww, wh);
  }

  /** Everything that does not move: skyline, facade, rooms, back-wall furniture, slide tube (back). */
  private paintBuilding() {
    const c = this.ctx;
    const per = period(this.hour);
    const night = per === "night";
    const groundY = floorBase(0) + SLAB;
    // distant skyline
    c.fillStyle = night ? "#1a2546" : per === "dusk" ? "#7a6a9a" : "#b9cfe0";
    for (let i = 0; i < 14; i++) { const x = WORLD.x0 + i * 200 - 20, h = 180 + ((i * 97) % 260); c.fillRect(x, groundY - h, 150, h); }
    if (night) { c.fillStyle = "#f6d98a"; for (let i = 0; i < 120; i++) { const x = WORLD.x0 + ((i * 89) % 2700), y = groundY - 30 - ((i * 53) % 380); c.fillRect(x, y, 5, 7); } }
    // street & lawn
    c.fillStyle = night ? "#2f4a33" : "#8cbf73"; c.fillRect(WORLD.x0, groundY, WORLD.x1 - WORLD.x0, 30);
    c.fillStyle = night ? "#3a3d46" : "#9aa0aa"; c.fillRect(WORLD.x0, groundY + 30, WORLD.x1 - WORLD.x0, WORLD.y1 - groundY - 30);
    c.fillStyle = "#e8e8e8"; for (let x = WORLD.x0; x < WORLD.x1; x += 90) c.fillRect(x, groundY + 80, 46, 5);
    for (const tx of [-100, 2215, 2265]) this.tree(tx, groundY + 6, 1.2);

    // facade frame
    const top = ROOF_Y, bottom = groundY;
    c.fillStyle = "#2b2f38"; c.fillRect(-WALL, top - 18, INTERIOR_W + WALL * 2, 18); // roof parapet
    c.fillStyle = GOLD; c.fillRect(-WALL, top - 20, INTERIOR_W + WALL * 2, 3);
    c.fillStyle = "#30343e"; c.fillRect(-WALL, top, WALL, bottom - top); c.fillRect(INTERIOR_W, top, WALL, bottom - top);
    for (const f of FLOORS) {
      const t = floorTop(f.n);
      c.fillStyle = "#3a3f4b"; c.fillRect(-WALL, t - SLAB, INTERIOR_W + 2 * WALL, SLAB);
      c.fillStyle = GOLD; c.font = "bold 13px system-ui, sans-serif"; c.textAlign = "center"; c.fillText(f.n === 0 ? "G" : `${f.n}F`, -WALL / 2, t + 22);
      this.paintFloor(f.n);
    }
    c.fillStyle = "#3a3f4b"; c.fillRect(-WALL, groundY - SLAB, INTERIOR_W + 2 * WALL, SLAB);
    // entrance (G, left)
    c.fillStyle = "rgba(170,210,235,0.5)"; c.fillRect(-WALL, floorTop(0) + 40, WALL, FH - SLAB - 40);
    c.fillStyle = GOLD; c.fillRect(-WALL - 40, floorTop(0) + 28, 40 + WALL, 8);

    this.paintRoof();
    this.paintSlideBack();
  }

  private paintRoof() {
    const c = this.ctx;
    const y = ROOF_Y - 18;
    // rooftop garden
    c.fillStyle = "#7fb069"; c.fillRect(40, y - 8, 820, 8); c.fillRect(1160, y - 8, 800, 8);
    for (let x = 70; x < 860; x += 90) this.bush(x, y - 6);
    for (let x = 1190; x < 1950; x += 110) this.bush(x, y - 6);
    for (const x of [200, 520, 1300, 1700]) { c.fillStyle = "#8a6a4a"; c.fillRect(x, y - 16, 56, 6); c.fillRect(x + 4, y - 10, 4, 10); c.fillRect(x + 48, y - 10, 4, 10); }
    for (const x of [360, 1500]) { c.fillStyle = "#e5544b"; c.beginPath(); c.moveTo(x - 40, y - 56); c.quadraticCurveTo(x, y - 80, x + 40, y - 56); c.closePath(); c.fill(); c.fillStyle = "#555"; c.fillRect(x - 2, y - 58, 4, 58); }
    // solar panels
    c.fillStyle = "#2c4a7a"; for (let i = 0; i < 4; i++) { c.save(); c.translate(1640 + i * 70, y - 22); c.transform(1, 0, -0.4, 1, 0, 0); c.fillRect(0, 0, 60, 16); c.restore(); }
    // signboard
    c.fillStyle = "#23262e"; c.fillRect(760, y - 112, 480, 70); c.fillRect(800, y - 42, 8, 42); c.fillRect(1192, y - 42, 8, 42);
    c.strokeStyle = GOLD; c.lineWidth = 3; c.strokeRect(766, y - 106, 468, 58);
    c.fillStyle = GOLD; c.font = "bold 34px Georgia, serif"; c.textAlign = "center"; c.fillText("DK AI HEADQUARTERS", 1000, y - 66);
    c.font = "12px system-ui, sans-serif"; c.fillStyle = "#e9dcbc"; c.fillText("DK HEALING · AI OFFICE", 1000, y - 52);
    // elevator machine room
    c.fillStyle = "#4a4f5c"; c.fillRect(ELEV.x0 - 10, y - 40, ELEV.x1 - ELEV.x0 + 20, 40);
  }

  private paintSlideBack() {
    const c = this.ctx;
    // supports
    c.strokeStyle = "#8b93a3"; c.lineWidth = 6;
    for (const p of PATH) { c.beginPath(); c.moveTo(p.x, p.y + 10); c.lineTo(INTERIOR_W + WALL, p.y + 10); c.stroke(); }
    c.beginPath(); c.moveTo(SLIDE.xR + 10, PATH[1].y); c.lineTo(SLIDE.xR + 10, floorBase(0) + SLAB); c.stroke();
    // tube (back half)
    c.lineCap = "round"; c.lineJoin = "round";
    c.strokeStyle = "#f2a33a"; c.lineWidth = 34; this.slideStroke();
    c.strokeStyle = "#ffd08a"; c.lineWidth = 22; this.slideStroke();
    // entrances in the wall
    for (let n = 3; n >= 0; n--) { const p = PATH[slideIndex(n)]; c.fillStyle = "#f2a33a"; c.fillRect(INTERIOR_W, p.y - 34, WALL, 40); }
    c.fillStyle = "#fff"; c.font = "bold 12px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText(this.opt.loc === "zh" ? "🛝 滑梯" : "🛝 SLIDE", SLIDE.xR + 30, PATH[0].y - 30);
  }
  private slideStroke() { const c = this.ctx; c.beginPath(); c.moveTo(INTERIOR_W - 10, PATH[0].y); for (const p of PATH) c.lineTo(p.x, p.y); c.lineTo(INTERIOR_W - 10, PATH[PATH.length - 1].y); c.stroke(); }
  private drawSlideFront() {
    const c = this.ctx;
    c.lineCap = "round"; c.lineJoin = "round";
    c.strokeStyle = "rgba(255,255,255,0.35)"; c.lineWidth = 30; this.slideStroke();
    c.strokeStyle = "rgba(255,255,255,0.6)"; c.lineWidth = 3;
    c.beginPath(); for (const [i, p] of PATH.entries()) { if (i) c.lineTo(p.x, p.y - 12); else c.moveTo(p.x, p.y - 12); } c.stroke();
  }

  private paintFloor(n: number) {
    const c = this.ctx;
    const t = floorTop(n), b = floorBase(n);
    for (const r of ROOMS.filter((r) => r.floor === n)) this.paintRoom(r, t, b);
    // elevator shaft
    c.fillStyle = "#3d424e"; c.fillRect(ELEV.x0, t, ELEV.x1 - ELEV.x0, b - t);
    c.fillStyle = "#555b68"; c.fillRect(ELEV.x0 + 8, t, 2, b - t); c.fillRect(ELEV.x1 - 10, t, 2, b - t);
    // ceiling lights
    c.fillStyle = "rgba(255,247,220,0.9)";
    for (let x = 60; x < INTERIOR_W; x += 160) if (x < ELEV.x0 - 20 || x > ELEV.x1 + 20) c.fillRect(x, t, 50, 4);
  }

  private paintRoom(r: Room, t: number, b: number) {
    const c = this.ctx;
    const x0 = r.x0, x1 = r.x1, w = x1 - x0;
    const wallB = b - FLOOR_DEPTH;
    // back wall
    c.fillStyle = r.color; c.fillRect(x0, t, w, wallB - t);
    c.fillStyle = shade(r.color, 0.93); c.fillRect(x0, wallB - 14, w, 14); // skirting
    // windows (show the sky)
    const [s0, s1] = SKY[period(this.hour)];
    const wins = r.kind === "server" ? 0 : Math.max(1, Math.floor(w / 130));
    for (let i = 0; i < wins; i++) {
      const wx = x0 + (w / wins) * i + (w / wins - 70) / 2, wy = t + 30;
      if (r.kind === "meeting" && i === 0 && wins === 1) continue;
      const g = c.createLinearGradient(0, wy, 0, wy + 60); g.addColorStop(0, s0); g.addColorStop(1, s1);
      c.fillStyle = "#fbfbf8"; c.fillRect(wx - 4, wy - 4, 78, 68);
      c.fillStyle = g; c.fillRect(wx, wy, 70, 60);
      c.fillStyle = "rgba(255,255,255,0.35)"; c.fillRect(wx + 34, wy, 2, 60); c.fillRect(wx, wy + 29, 70, 2);
    }
    // floor band (perspective)
    const floorCol = r.kind === "garden" ? "#9bc77f" : r.kind === "pantry" || r.kind === "cafe" ? "#e8dccb" : r.kind === "server" ? "#b8bec8" : r.kind === "founder" ? "#c9a77a" : "#d9c6a8";
    c.fillStyle = floorCol;
    c.beginPath(); c.moveTo(x0, wallB); c.lineTo(x1, wallB); c.lineTo(x1, b); c.lineTo(x0, b); c.fill();
    c.fillStyle = "rgba(0,0,0,0.06)"; for (let x = x0; x < x1; x += 24) c.fillRect(x, wallB, 1, FLOOR_DEPTH);
    // partition (glass) on the right edge
    if (x1 !== ELEV.x0 && x1 !== INTERIOR_W) { c.fillStyle = "rgba(190,215,230,0.55)"; c.fillRect(x1 - 3, t, 6, wallB - t + 6); c.fillStyle = "#9aa4b2"; c.fillRect(x1 - 1, t, 2, wallB - t + 6); }
    // room sign
    c.fillStyle = "rgba(35,38,46,0.85)";
    const label = this.opt.loc === "zh" ? r.name_zh : r.name;
    c.font = "bold 11px system-ui, sans-serif"; c.textAlign = "left";
    const lw = Math.min(w - 16, c.measureText(label).width + 14);
    c.fillRect(x0 + 8, t + 8, lw, 17);
    c.fillStyle = "#f3e7c9"; c.fillText(label, x0 + 15, t + 20, lw - 12);
    this.paintDecor(r, t, wallB, b);
  }

  /** Back-wall furniture per room kind. */
  private paintDecor(r: Room, t: number, wallB: number, b: number) {
    const c = this.ctx;
    const x0 = r.x0, x1 = r.x1;
    const plant = (x: number) => this.plant(x, wallB + 6);
    switch (r.kind) {
      case "founder": {
        this.shelf(x0 + 14, wallB - 90, 50, 90);
        c.fillStyle = "#6b3f2a"; this.round(x0 + 190, wallB - 28, 90, 30, 6); c.fill(); // sofa
        c.fillStyle = "#83503a"; this.round(x0 + 192, wallB - 40, 86, 16, 6); c.fill();
        this.tv(x0 + 200, t + 34, 70, 40, "#16324f");
        c.fillStyle = GOLD; c.font = "18px serif"; c.textAlign = "center"; c.fillText("🏆", x0 + 90, wallB - 76);
        plant(x1 - 20);
        break;
      }
      case "meeting": {
        this.tv(x0 + (x1 - x0) / 2 - 45, t + 34, 90, 50, "#1d2a3a");
        c.fillStyle = "#fff"; c.fillRect(x0 + 12, t + 40, 40, 50); c.strokeStyle = "#ccc"; c.strokeRect(x0 + 12, t + 40, 40, 50);
        plant(x1 - 18);
        break;
      }
      case "pantry": {
        // counter + cabinets
        c.fillStyle = "#d8d0c4"; c.fillRect(x0 + 10, wallB - 38, 110, 38);
        c.fillStyle = "#b9ad9c"; for (let i = 0; i < 3; i++) c.fillRect(x0 + 14 + i * 36, wallB - 32, 32, 28);
        c.fillStyle = "#f4f1ea"; c.fillRect(x0 + 8, wallB - 42, 114, 5);
        c.fillStyle = "#cfc3b0"; c.fillRect(x0 + 10, t + 34, 110, 30);
        c.fillStyle = "#3a3a3a"; c.fillRect(x0 + 18, wallB - 64, 22, 22); c.fillStyle = "#c0392b"; c.fillRect(x0 + 22, wallB - 58, 6, 4); // coffee machine
        c.fillStyle = "#777"; c.fillRect(x0 + 50, wallB - 58, 30, 16); // microwave
        c.fillStyle = "#cfe8f5"; c.fillRect(x0 + 92, wallB - 70, 18, 28); // water dispenser
        c.fillStyle = "#eef2f5"; c.fillRect(x1 - 44, wallB - 86, 34, 86); c.fillStyle = "#c9d1d8"; c.fillRect(x1 - 44, wallB - 56, 34, 2); // fridge
        c.font = "12px serif"; c.textAlign = "center"; c.fillText("🍎", x0 + 70, wallB - 44);
        c.fillStyle = "#555"; c.font = "bold 10px system-ui"; c.fillText(this.opt.loc === "zh" ? "PANTRY 茶水间" : "PANTRY", x0 + 65, t + 54);
        break;
      }
      case "reception": {
        c.fillStyle = GOLD; c.font = "bold 26px Georgia, serif"; c.textAlign = "center"; c.fillText("DK", x0 + 150, t + 70);
        c.fillStyle = "#6c6f78"; this.round(x0 + 200, wallB - 26, 80, 26, 6); c.fill();
        plant(x0 + 20); plant(x1 - 14);
        break;
      }
      case "security": {
        c.fillStyle = "#1e2530"; c.fillRect(x0 + 20, t + 34, 120, 70);
        c.fillStyle = "#3d6b8f"; for (let i = 0; i < 6; i++) c.fillRect(x0 + 24 + (i % 3) * 39, t + 38 + Math.floor(i / 3) * 33, 35, 29);
        break;
      }
      case "garden": {
        for (const x of [x0 + 60, x0 + 380]) this.tree(x, wallB + 10, 1.4);
        c.fillStyle = "#9fc4d8"; c.beginPath(); c.ellipse(x0 + 220, wallB + 10, 60, 12, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = "#b9b0a2"; c.fillRect(x0 + 214, wallB - 30, 12, 34);
        c.fillStyle = "#8a6a4a"; c.fillRect(x0 + 300, wallB - 4, 60, 6);
        plant(x0 + 150); plant(x0 + 450);
        break;
      }
      case "cafe": {
        c.fillStyle = "#3b2b22"; c.fillRect(x0 + 20, t + 34, 110, 52); c.fillStyle = "#f3e7c9"; c.font = "10px system-ui"; c.textAlign = "left";
        ["MENU", "Latte  9", "Mocha 10", "Teh   5"].forEach((s, i) => c.fillText(s, x0 + 28, t + 48 + i * 11));
        c.fillStyle = "#555"; c.fillRect(x0 + 150, wallB - 54, 30, 24);
        plant(x1 - 18);
        break;
      }
      case "lounge": {
        c.fillStyle = "#7b6fb0"; this.round(x0 + 20, wallB - 26, 110, 28, 8); c.fill(); c.fillStyle = "#8f84c4"; this.round(x0 + 22, wallB - 40, 106, 16, 6); c.fill();
        this.tv(x0 + 150, t + 40, 66, 38, "#222");
        c.fillStyle = "#e07a5f"; c.beginPath(); c.ellipse(x1 - 50, wallB + 4, 22, 14, 0, 0, Math.PI * 2); c.fill();
        plant(x1 - 14);
        break;
      }
      case "facilities": {
        this.shelf(x0 + 14, wallB - 80, 60, 80);
        c.fillStyle = "#5aa1c9"; c.fillRect(x0 + 100, wallB - 30, 40, 30); c.fillStyle = "#333"; c.fillRect(x0 + 104, wallB - 2, 6, 4); c.fillRect(x0 + 130, wallB - 2, 6, 4);
        c.strokeStyle = "#8a6a4a"; c.lineWidth = 3; c.beginPath(); c.moveTo(x0 + 160, wallB - 70); c.lineTo(x0 + 170, wallB); c.stroke();
        c.fillStyle = "#666"; c.fillRect(x1 - 50, wallB - 6, 34, 6); // vacuum dock
        break;
      }
      case "server": {
        for (let i = 0; i < 4; i++) { c.fillStyle = "#1f2329"; c.fillRect(x0 + 16 + i * 40, wallB - 110, 32, 110); c.fillStyle = "#2f353e"; for (let j = 0; j < 9; j++) c.fillRect(x0 + 19 + i * 40, wallB - 104 + j * 12, 26, 8); }
        break;
      }
      case "lab": {
        c.fillStyle = "#1a2230"; c.fillRect(x1 - 110, t + 34, 96, 56);
        c.strokeStyle = "#4fd1c5"; c.lineWidth = 2; c.beginPath(); for (let i = 0; i < 9; i++) c.lineTo(x1 - 104 + i * 10, t + 76 - ((i * 37) % 30)); c.stroke();
        if (r.id === "f2_qa") { c.fillStyle = "#8e44ad"; c.fillRect(x1 - 40, wallB - 70, 26, 70); c.fillStyle = "#3df"; c.fillRect(x1 - 36, wallB - 64, 18, 14); }
        break;
      }
      default: {
        if (x1 - x0 >= 200) this.shelf(x1 - 60, wallB - 70, 44, 70);
        c.fillStyle = "#fff"; c.fillRect(x0 + 14, t + 100, 0, 0);
        plant(x1 - 16);
        if (r.division) { c.fillStyle = "rgba(0,0,0,0.5)"; c.font = "bold 10px system-ui"; c.textAlign = "left"; c.fillText("★ " + (this.opt.loc === "zh" ? "品牌" : "Brand"), x0 + 12, t + 40); }
      }
    }
    // empty / off-shift desk notes
    for (const s of SEATS.filter((s) => s.room === r.id)) {
      const note = this.deskNotes.get(s.code);
      if (!note) continue;
      c.fillStyle = "rgba(255,255,255,0.8)"; c.font = "8px system-ui"; c.textAlign = "center";
      const wdt = Math.min(76, c.measureText(note).width + 8);
      c.fillRect(s.x - wdt / 2, wallB - 70, wdt, 13);
      c.fillStyle = "#666"; c.fillText(note, s.x, wallB - 60, wdt - 4);
    }
    void b;
  }

  /** Furniture drawn in front of seated people: desks, counters, meeting tables. */
  private foreground(n: number, here: Actor[]) {
    const c = this.ctx;
    const b = floorBase(n);
    for (const s of SEATS.filter((s) => s.floor === n)) {
      const r = roomById(s.room)!;
      const a = here.find((x) => x.code === s.code && x.pose === "sit" && Math.abs(x.x - s.x) < 2 && x.mode === "desk");
      const lit = !!a && BUSY_STATES.includes(a.actual);
      if (r.kind === "reception" || r.kind === "cafe" || r.kind === "security") {
        c.fillStyle = r.kind === "cafe" ? "#7a4f32" : r.kind === "security" ? "#4b5260" : "#f4efe6";
        this.round(s.x - 44, b - 34, 88, 30, 4); c.fill();
        c.fillStyle = r.kind === "reception" ? GOLD : "rgba(0,0,0,0.15)"; c.fillRect(s.x - 44, b - 34, 88, 4);
        continue;
      }
      if (r.kind === "facilities") continue;
      this.desk(s.x, b, lit, a ? a.department : null);
    }
    // founder desk
    if (n === FOUNDER_SEAT.floor) this.desk(FOUNDER_SEAT.x, b, true, "founder", true);
    // meeting tables
    for (const r of ROOMS.filter((r) => r.floor === n && r.kind === "meeting")) {
      const t = meetingTable(r);
      c.fillStyle = "#5a3d2b"; this.round(t.x0, b - 30, t.x1 - t.x0, 10, 4); c.fill();
      c.fillStyle = "#3f2a1e"; c.fillRect(t.x0 + 10, b - 20, 6, 16); c.fillRect(t.x1 - 16, b - 20, 6, 16);
      if (this.meetings.some((m) => m.room_code === r.id)) { c.font = "10px serif"; c.textAlign = "center"; for (let x = t.x0 + 20; x < t.x1 - 10; x += 40) c.fillText("📄", x, b - 31); }
    }
    // cafe tables & pantry high table
    if (n === 0) for (const x of [1210, 1290]) { c.fillStyle = "#8a6a4a"; c.fillRect(x - 16, b - 24, 32, 4); c.fillRect(x - 2, b - 22, 4, 18); }
    const p = pantryOf(n);
    c.fillStyle = "#9b8b78"; c.fillRect(p.x0 + 120, b - 30, 26, 4); c.fillRect(p.x0 + 131, b - 28, 4, 24);
    // elevator doors on this floor
    const e = this.elev;
    const open = e.floor === n && (e.phase === "opening" || e.phase === "open" || e.phase === "closing") ? e.door : 0;
    const dw = (ELEV.x1 - ELEV.x0 - 16) / 2;
    c.fillStyle = "#9aa3b0";
    c.fillRect(ELEV.x0 + 8, floorTop(n) + 50, dw * (1 - open), b - floorTop(n) - 50);
    c.fillRect(ELEV.x1 - 8 - dw * (1 - open), floorTop(n) + 50, dw * (1 - open), b - floorTop(n) - 50);
    if (open < 1) { c.fillStyle = "#7d8592"; c.fillRect(ELEV.cx - 1, floorTop(n) + 50, 2, b - floorTop(n) - 50); }
    c.fillStyle = "#2b2f38"; c.fillRect(ELEV.x0 + 20, floorTop(n) + 30, 40, 14);
    c.fillStyle = "#ff8a3d"; c.font = "bold 10px monospace"; c.textAlign = "center"; c.fillText(e.floor === 0 ? "G" : `${e.floor}F`, ELEV.cx, floorTop(n) + 41);
  }

  private drawElevator() {
    const c = this.ctx, e = this.elev;
    const y = e.y, h = FH - SLAB;
    c.strokeStyle = "#20232a"; c.lineWidth = 2; c.beginPath(); c.moveTo(ELEV.cx, ROOF_Y - 20); c.lineTo(ELEV.cx, y); c.stroke();
    c.fillStyle = "#c8ccd4"; c.fillRect(ELEV.x0 + 6, y + 44, ELEV.x1 - ELEV.x0 - 12, h - 44);
    c.fillStyle = "#e9ecf1"; c.fillRect(ELEV.x0 + 10, y + 48, ELEV.x1 - ELEV.x0 - 20, h - 52);
    for (const r of e.riders) this.person(r, this.time);
  }

  private drawMeetingBanners() {
    const c = this.ctx;
    const shown = new Set<string>();
    for (const m of this.meetings) {
      if (shown.has(m.room_code!)) continue;
      shown.add(m.room_code!);
      const r = roomById(m.room_code!)!;
      const t = floorTop(r.floor);
      const cx = (r.x0 + r.x1) / 2;
      // TV on the wall shows the meeting
      c.fillStyle = "#123"; c.fillRect(cx - 43, t + 36, 86, 46);
      c.fillStyle = "#4fd1c5"; c.font = "bold 10px system-ui"; c.textAlign = "center";
      c.fillText(this.opt.labels.meeting, cx, t + 52);
      c.fillStyle = "#e6f6f4"; c.font = "9px system-ui"; c.fillText(m.ref_no ?? "", cx, t + 66);
      c.fillStyle = "#e5544b"; c.beginPath(); c.arc(cx + 34, t + 44, 3 + Math.sin(this.time / 300), 0, Math.PI * 2); c.fill();
    }
  }

  private nightDim(n: number, here: Actor[]) {
    const c = this.ctx;
    for (const r of ROOMS.filter((r) => r.floor === n)) {
      const occupied = here.some((a) => a.x >= r.x0 && a.x < r.x1) || this.meetings.some((m) => m.room_code === r.id) || (r.kind === "founder" && n === 3);
      if (occupied || r.kind === "pantry" || r.kind === "reception" || r.kind === "security") continue;
      c.fillStyle = "rgba(10,16,40,0.38)"; c.fillRect(r.x0, floorTop(n), r.x1 - r.x0, FH - SLAB);
    }
  }

  // ------------------------------------------------------------------ sprites
  private person(a: Actor, now: number) {
    const c = this.ctx;
    const p = this.posOf(a);
    const sitting = a.pose === "sit" || a.inCar === false && !!a.slide;
    const walking = a.pose === "walk";
    const bob = walking ? Math.abs(Math.sin(now / 110 + a.phase)) * 2 : 0;
    const x = p.x, y = p.y - bob;
    const away = a.row === "front";
    const sel = this.selected === a.id || (a.kind === "founder" && this.selected === "FOUNDER");
    // shadow
    if (!a.slide) { c.fillStyle = "rgba(0,0,0,0.15)"; c.beginPath(); c.ellipse(x, p.y + (sitting ? 10 : 2), 11, 3, 0, 0, Math.PI * 2); c.fill(); }
    if (sel) { c.strokeStyle = GOLD; c.lineWidth = 2; c.beginPath(); c.ellipse(x, p.y + (sitting ? 10 : 2), 15, 5, 0, 0, Math.PI * 2); c.stroke(); }
    // legs
    c.fillStyle = "#2f3340";
    if (sitting) { c.fillRect(x - 6, y - 2, 5, 8); c.fillRect(x + 1, y - 2, 5, 8); }
    else { const s = walking ? Math.sin(now / 110 + a.phase) * 4 : 0; c.fillRect(x - 6 + s, y - 12, 5, 12); c.fillRect(x + 1 - s, y - 12, 5, 12); }
    // body
    const by = sitting ? y - 18 : y - 28;
    c.fillStyle = a.color; this.round(x - 9, by, 18, 18, 5); c.fill();
    if (!away) { c.fillStyle = "rgba(255,255,255,0.85)"; c.beginPath(); c.moveTo(x - 4, by); c.lineTo(x, by + 5); c.lineTo(x + 4, by); c.fill(); }
    // arms
    c.fillStyle = shade(a.color, 0.85);
    const armSwing = walking ? Math.sin(now / 110 + a.phase) * 3 : 0;
    c.fillRect(x - 12, by + 2 + armSwing, 4, 12); c.fillRect(x + 8, by + 2 - armSwing, 4, 12);
    // head
    const hy = by - 9;
    c.fillStyle = a.skin; c.beginPath(); c.arc(x, hy, 9, 0, Math.PI * 2); c.fill();
    c.fillStyle = a.hair;
    if (away) { c.beginPath(); c.arc(x, hy, 9.4, 0, Math.PI * 2); c.fill(); }
    else { c.beginPath(); c.arc(x, hy - 1, 9.4, Math.PI * 1.02, Math.PI * 1.98); c.fill(); c.fillRect(x - 9, hy - 3, 3, 6); c.fillRect(x + 6, hy - 3, 3, 6);
      c.fillStyle = "#222"; const ex = a.pose === "walk" || a.slide ? p.dir * 2 : 0; c.fillRect(x - 4 + ex, hy + 1, 2, 2.5); c.fillRect(x + 2 + ex, hy + 1, 2, 2.5);
      c.fillStyle = "rgba(230,120,120,0.35)"; c.fillRect(x - 7, hy + 4, 3, 2); c.fillRect(x + 4, hy + 4, 3, 2); }
    if (a.kind === "founder") { c.fillStyle = GOLD; c.font = "10px serif"; c.textAlign = "center"; c.fillText("👑", x, hy - 9); }
    if (a.code === "AI-033") { c.fillStyle = "#1f2a44"; c.fillRect(x - 9, hy - 10, 18, 5); }
    if (a.code === "AI-031") { c.fillStyle = "#fff"; c.fillRect(x - 6, by + 6, 12, 12); }
    // props
    if (a.mop) { c.strokeStyle = "#8a6a4a"; c.lineWidth = 2; const sw = Math.sin(now / 160) * 6; c.beginPath(); c.moveTo(x + 10, by + 4); c.lineTo(x + 18 + sw, p.y + 2); c.stroke(); c.fillStyle = "#cfd8dc"; c.fillRect(x + 12 + sw, p.y - 1, 12, 4); }
    if (a.carry) { c.font = "11px serif"; c.textAlign = "center"; c.fillText(a.carry, x + 13, by + 16); }
    if (a.slide) { c.font = "10px serif"; c.textAlign = "center"; c.fillText("💨", x - p.dir * 16, y - 6); }
  }

  private label(a: Actor, now: number) {
    const c = this.ctx;
    const p = this.posOf(a);
    const sitting = a.pose === "sit";
    const top = p.y - (sitting ? 40 : 50);
    const crowd = a.mode === "meeting" && a.pose === "sit";
    const showName = (this.zoom > (crowd ? 1.3 : 0.42)) || this.selected === a.id || this.hoverId === a.id || (a.kind === "founder" && this.selected === "FOUNDER");
    const icon = a.temp?.icon ?? (a.kind === "agent" && a.mode === "desk" ? stateIcon(a.actual) : "");
    const s = 1 / Math.max(0.55, Math.min(1.4, this.zoom));
    if (showName) {
      c.font = `${Math.round(10 * s)}px system-ui, sans-serif`; c.textAlign = "center";
      const text = `${a.avatar} ${a.name}`;
      const w = c.measureText(text).width + 8 * s;
      c.fillStyle = a.kind === "founder" ? "rgba(201,162,74,0.95)" : "rgba(255,255,255,0.92)";
      this.round(p.x - w / 2, top - 13 * s, w, 14 * s, 4 * s); c.fill();
      c.fillStyle = a.kind === "founder" ? "#fff" : "#222"; c.fillText(text, p.x, top - 3 * s);
    }
    if (icon && a.pose !== "hidden") {
      const bob = Math.sin(now / 400 + a.phase) * 1.5;
      const iy = top - (showName ? 30 : 14) * s + bob;
      c.fillStyle = "rgba(255,255,255,0.95)"; c.beginPath(); c.arc(p.x, iy, 10 * s, 0, Math.PI * 2); c.fill();
      c.strokeStyle = a.actual === "error" ? "#e5544b" : "rgba(0,0,0,0.12)"; c.lineWidth = 1; c.stroke();
      c.font = `${Math.round(12 * s)}px serif`; c.textAlign = "center"; c.fillText(icon === "💻" ? workProp(a.department) : icon, p.x, iy + 4 * s);
    }
  }

  private desk(x: number, b: number, lit: boolean, dept: string | null, big = false) {
    const c = this.ctx;
    const w = big ? 110 : 64;
    c.fillStyle = big ? "#5a3d2b" : "#efe7da"; this.round(x - w / 2, b - 24, w, 6, 2); c.fill();
    c.fillStyle = big ? "#4a3022" : "#d4c8b6"; c.fillRect(x - w / 2 + 2, b - 18, w - 4, 16);
    c.fillStyle = "rgba(0,0,0,0.12)"; c.fillRect(x - w / 2 + 2, b - 4, w - 4, 2);
    // monitor beside the person
    const mx = x + (big ? 26 : 18);
    c.fillStyle = "#2a2d34"; c.fillRect(mx - 1, b - 30, 2, 6);
    c.fillStyle = "#2a2d34"; c.beginPath(); c.moveTo(mx - 12, b - 46); c.lineTo(mx + 10, b - 48); c.lineTo(mx + 10, b - 30); c.lineTo(mx - 12, b - 30); c.fill();
    c.fillStyle = lit ? "#7fd3ff" : "#3d434f"; c.beginPath(); c.moveTo(mx - 10, b - 44); c.lineTo(mx + 8, b - 46); c.lineTo(mx + 8, b - 32); c.lineTo(mx - 10, b - 32); c.fill();
    if (lit) { c.fillStyle = "rgba(127,211,255,0.18)"; c.beginPath(); c.arc(mx, b - 38, 20, 0, Math.PI * 2); c.fill(); }
    c.font = "10px serif"; c.textAlign = "center";
    if (dept === "finance") c.fillText("🧮", x - w / 2 + 10, b - 26);
    else if (dept === "creative_studio") c.fillText("🎨", x - w / 2 + 10, b - 26);
    else c.fillText("☕", x - w / 2 + 9, b - 26);
  }
  private vacuum(x: number, y: number, docked: boolean) {
    const c = this.ctx;
    c.fillStyle = "#2c2f36"; c.beginPath(); c.ellipse(x, y, 11, 4, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#4a505c"; c.beginPath(); c.ellipse(x, y - 3, 10, 3, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = docked ? "#f2c94c" : "#3ddc84"; c.fillRect(x - 1, y - 5, 2, 2);
  }
  private wetSign(x: number, y: number) {
    const c = this.ctx;
    c.fillStyle = "#f2c94c"; c.beginPath(); c.moveTo(x - 7, y); c.lineTo(x, y - 20); c.lineTo(x + 7, y); c.fill();
    c.fillStyle = "#333"; c.font = "bold 8px system-ui"; c.textAlign = "center"; c.fillText("!", x, y - 5);
  }
  private plant(x: number, y: number) {
    const c = this.ctx;
    c.fillStyle = "#b5835a"; c.fillRect(x - 7, y - 16, 14, 14);
    c.fillStyle = "#4f9a57"; c.beginPath(); c.ellipse(x, y - 24, 10, 12, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#66b56d"; c.beginPath(); c.ellipse(x - 5, y - 28, 6, 8, -0.4, 0, Math.PI * 2); c.fill();
  }
  private bush(x: number, y: number) { const c = this.ctx; c.fillStyle = "#4f9a57"; c.beginPath(); c.ellipse(x, y - 8, 18, 12, 0, 0, Math.PI * 2); c.fill(); c.fillStyle = "#e88aa8"; c.fillRect(x - 6, y - 14, 3, 3); c.fillRect(x + 5, y - 10, 3, 3); }
  private tree(x: number, y: number, s: number) {
    const c = this.ctx;
    c.fillStyle = "#7a5638"; c.fillRect(x - 4 * s, y - 50 * s, 8 * s, 50 * s);
    c.fillStyle = "#4b8f50"; c.beginPath(); c.arc(x, y - 62 * s, 26 * s, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#5fa864"; c.beginPath(); c.arc(x - 10 * s, y - 70 * s, 16 * s, 0, Math.PI * 2); c.fill();
  }
  private shelf(x: number, y: number, w: number, h: number) {
    const c = this.ctx;
    c.fillStyle = "#8a6a4a"; c.fillRect(x, y, w, h);
    const cols = ["#c0392b", "#2980b9", "#27ae60", "#f39c12", "#8e44ad"];
    for (let j = 0; j < Math.floor(h / 22); j++) for (let i = 0; i < Math.floor((w - 6) / 7); i++) { c.fillStyle = cols[(i + j * 2) % cols.length]; c.fillRect(x + 4 + i * 7, y + 4 + j * 22, 5, 15); }
  }
  private tv(x: number, y: number, w: number, h: number, col: string) { const c = this.ctx; c.fillStyle = "#15171c"; c.fillRect(x - 3, y - 3, w + 6, h + 6); c.fillStyle = col; c.fillRect(x, y, w, h); }
  private round(x: number, y: number, w: number, h: number, r: number) {
    const c = this.ctx;
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
}
