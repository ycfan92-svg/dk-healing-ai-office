/**
 * Living virtual office renderer — plain Canvas 2D, no game-engine dependency.
 * Tile map + A* pathfinding + per-character plan queue + camera (pan / zoom / pinch).
 * Business states come from real records (setData); wandering / coffee / cleaning are
 * local visual simulation only and never call the server or any AI model.
 */
import {
  ELEVATOR, findPath, FOUNDER_SEAT, GRID_H, GRID_W, LOBBY, makeGrid, OBJECTS, regionAt, roomById, ROOMS, SEATS, seatOf, TEA_POINT, ENTRANCE,
  type Obj,
} from "@/lib/hq/office/map";
import { officeState, stateIcon, workProp, type OfficeAgent, type Presence } from "@/lib/hq/office/state";

const TW = 64, TH = 32;
const CS = 1.3; // character scale
type Pt = { x: number; y: number };
type Step =
  | { t: "walk"; to: Pt }
  | { t: "elevator"; floor: number }
  | { t: "wait"; ms: number; bubble?: string; prop?: string; pose?: Pose }
  | { t: "sit" }
  | { t: "hide" }
  | { t: "call"; fn: () => void };
type Pose = "stand" | "sit" | "walk";

type Char = {
  id: string; code: string; name: string; color: string; avatar: string;
  kind: "agent" | "npc" | "founder";
  department: string | null;
  floor: number; x: number; y: number;
  path: Pt[]; plan: Step[]; wait: number;
  pose: Pose; visible: boolean;
  actual: string; presence: Presence;
  temp?: { icon: string; until: number; prop?: string };
  nextIdle: number; phase: number;
  busy: boolean; // running a scripted plan (delivery / coffee / patrol)
};

export type OfficeSelection = { type: "agent"; id: string } | { type: "room"; id: string } | { type: "founder" } | null;
export type EngineOptions = {
  loc: "zh" | "en";
  perf: boolean;
  onSelect: (s: OfficeSelection) => void;
  onRoom: (roomId: string | null) => void;
  labels: { offShift: string; notEnabled: string; paused: string; you: string };
};

const SKIN = ["#f3d2b6", "#e8c1a0", "#d9a982", "#f5dcc8"];
const HAIR = ["#3b2a20", "#5a3a26", "#1f1f24", "#8a5a3a", "#b0835a", "#2d2d3a"];
const hash = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const shade = (hex: string, f: number) => {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`;
};
/** tile-corner coordinates → world pixels */
const iso = (cx: number, cy: number) => ({ x: (cx - cy) * (TW / 2), y: (cx + cy) * (TH / 2) });

export class OfficeEngine {
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private w = 0; private h = 0;
  private zoom = 1; private ox = 0; private oy = 0;
  private floor = 3;
  private chars = new Map<string, Char>();
  private grids = new Map<number, ReturnType<typeof makeGrid>>();
  private raf = 0; private last = 0; private frame = 0;
  private running = true;
  private seenEvents = new Set<string>();
  private firstData = true;
  private hour = 12;
  private security = { ok: true, open: 0 };
  private deskLabels = new Map<string, { text: string }>();
  private staticCache: { key: string; canvas: HTMLCanvasElement; scale: number } | null = null;
  private lastZoomAt = 0;
  private hover: string | null = null;
  private selected: string | null = null;
  private pointers = new Map<number, Pt>();
  private drag: { x: number; y: number; ox: number; oy: number; moved: boolean; pinch?: number; zoom?: number } | null = null;
  private keys = new Set<string>();
  private currentRoom: string | null = null;
  private ro: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement, private opt: EngineOptions) {
    this.ctx = canvas.getContext("2d")!;
    for (let f = 0; f <= 3; f++) this.grids.set(f, makeGrid(f));
    this.ro = new ResizeObserver(() => this.resize());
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
  setFloor(n: number) {
    if (n === this.floor) return;
    this.floor = n;
    this.staticCache = null;
    const f = this.chars.get("FOUNDER");
    if (f) { f.plan = []; f.path = []; f.floor = n; f.x = LOBBY.x; f.y = LOBBY.y; f.pose = "stand"; f.temp = { icon: "🛗", until: performance.now() + 1200 }; }
    this.setRoom(null);
  }
  getFloor() { return this.floor; }
  zoomBy(f: number) { this.zoomAt(this.w / 2, this.h / 2, f); }
  fit() {
    const ww = (GRID_W + GRID_H) * (TW / 2), wh = (GRID_W + GRID_H) * (TH / 2) + 90;
    this.zoom = Math.max(0.35, Math.min(1.6, Math.min(this.w / (ww + 40), this.h / (wh + 40)) * 1.15));
    const c = iso(GRID_W / 2, GRID_H / 2);
    this.ox = this.w / 2 - c.x * this.zoom;
    this.oy = this.h / 2 - (c.y - 30) * this.zoom;
    this.lastZoomAt = performance.now();
  }
  select(id: string | null) { this.selected = id; }
  focusAgent(id: string) {
    const c = this.chars.get(id);
    if (!c) return;
    if (c.visible && c.floor !== this.floor) { this.setFloor(c.floor); this.opt.onRoom(null); }
    const p = iso(c.x + 0.5, c.y + 0.5);
    this.ox = this.w / 2 - p.x * this.zoom; this.oy = this.h / 2 - p.y * this.zoom;
  }
  agentFloor(id: string) { const c = this.chars.get(id); return c?.visible ? c.floor : seatOf(c?.code ?? "")?.floor ?? null; }

  setData(agents: OfficeAgent[], events: { id: string; kind: string; to_status: string | null; actor: string | null; assignee: string | null; auto_closed: boolean }[], hour: number, security: { ok: boolean; open: number }) {
    this.hour = hour;
    this.security = security;
    const labels = new Map<string, { text: string }>();
    for (const a of agents) {
      const seat = seatOf(a.code);
      if (!seat) continue;
      const st = officeState(a, hour);
      let c = this.chars.get(a.id);
      if (!c) {
        c = {
          id: a.id, code: a.code, name: a.name, color: a.color, avatar: a.avatar, kind: a.is_npc ? "npc" : "agent", department: a.department,
          floor: seat.floor, x: seat.x, y: seat.y, path: [], plan: [], wait: 0, pose: "sit", visible: st.presence === "present",
          actual: st.actual, presence: st.presence, nextIdle: performance.now() + 5000 + Math.random() * 40000, phase: Math.random() * 6, busy: false,
        };
        this.chars.set(a.id, c);
      } else {
        const was = c.presence;
        c.name = a.name; c.color = a.color; c.avatar = a.avatar; c.actual = st.actual; c.presence = st.presence; c.department = a.department;
        if (!this.firstData && was !== st.presence) {
          if (st.presence === "present") this.arrive(c);
          else this.leave(c);
        } else if (this.firstData) c.visible = st.presence === "present";
        // Real work pulls the agent back to the desk (interrupts a visual coffee break).
        if (["working", "reviewing", "waiting_approval", "waiting_data", "error"].includes(st.actual) && c.busy && !c.plan.some((s) => s.t === "elevator")) this.goSeat(c);
      }
      if (st.presence !== "present") labels.set(seat.code, { text: `${a.name} · ${st.presence === "off_shift" ? this.opt.labels.offShift : a.activation === "paused" ? this.opt.labels.paused : this.opt.labels.notEnabled}` });
    }
    const labelKey = [...labels.entries()].map(([k, v]) => k + v.text).join("|");
    if (labelKey !== [...this.deskLabels.entries()].map(([k, v]) => k + v.text).join("|")) { this.deskLabels = labels; this.staticCache = null; }

    // Real task events → visual hand-offs (only events that arrive while the office is open).
    for (const e of [...events].reverse()) {
      if (this.seenEvents.has(e.id)) continue;
      this.seenEvents.add(e.id);
      if (this.firstData) continue;
      if ((e.kind === "created" || e.kind === "assigned") && e.actor && e.assignee && e.actor !== e.assignee) this.deliver(e.actor, e.assignee);
      if (e.kind === "status" && e.to_status === "completed" && !e.auto_closed && e.assignee) {
        const c = this.chars.get(e.assignee);
        if (c?.visible) c.temp = { icon: "🎉", until: performance.now() + 4000 };
      }
    }
    this.firstData = false;
  }

  // ------------------------------------------------------------------ behaviour
  private spawnFounder() {
    this.chars.set("FOUNDER", {
      id: "FOUNDER", code: "FOUNDER", name: this.opt.labels.you, color: "#c9a24a", avatar: "👑", kind: "founder", department: null,
      floor: FOUNDER_SEAT.floor, x: FOUNDER_SEAT.x, y: FOUNDER_SEAT.y, path: [], plan: [], wait: 0, pose: "sit", visible: true,
      actual: "founder", presence: "present", nextIdle: Infinity, phase: 0, busy: false,
    });
  }

  private route(c: Char, floor: number, to: Pt): Step[] {
    if (c.floor === floor) return [{ t: "walk", to }];
    return [{ t: "walk", to: LOBBY }, { t: "elevator", floor }, { t: "walk", to }];
  }
  private goSeat(c: Char) {
    const seat = seatOf(c.code);
    if (!seat) return;
    c.plan = [...this.route(c, seat.floor, seat), { t: "sit" }, { t: "call", fn: () => { c.busy = false; } }];
    c.path = []; c.wait = 0;
  }
  private arrive(c: Char) {
    const seat = seatOf(c.code)!;
    c.visible = true; c.floor = seat.floor; c.x = LOBBY.x; c.y = LOBBY.y; c.pose = "walk";
    c.temp = { icon: "👋", until: performance.now() + 2500 };
    this.goSeat(c);
  }
  private leave(c: Char) {
    c.busy = true;
    c.plan = [{ t: "walk", to: LOBBY }, { t: "hide" }];
    c.path = []; c.wait = 0;
  }
  private neighbourOf(floor: number, p: Pt): Pt {
    const g = this.grids.get(floor)!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [-1, -1]]) if (g.walkable(p.x + dx, p.y + dy) && regionAt(floor, p.x + dx, p.y + dy) === regionAt(floor, p.x, p.y)) return { x: p.x + dx, y: p.y + dy };
    return p;
  }
  /** NOVA (or any agent) hands a task to a colleague: walk over with a document, then back. */
  private deliver(fromId: string, toId: string) {
    const a = this.chars.get(fromId), b = this.chars.get(toId);
    const seatB = b ? seatOf(b.code) : undefined;
    if (!a || !a.visible || a.kind !== "agent" || !seatB) return;
    a.busy = true;
    a.plan = [...this.route(a, seatB.floor, this.neighbourOf(seatB.floor, seatB)), { t: "wait", ms: 2600, bubble: "📄" }];
    a.path = []; a.wait = 0;
    const back = seatOf(a.code)!;
    a.plan.push(...(seatB.floor === back.floor ? [{ t: "walk", to: back } as Step] : [{ t: "walk", to: LOBBY } as Step, { t: "elevator", floor: back.floor } as Step, { t: "walk", to: back } as Step]), { t: "sit" }, { t: "call", fn: () => { a.busy = false; } });
    if (b?.visible) b.temp = { icon: "📥", until: performance.now() + 9000 };
  }

  private idle(c: Char, now: number) {
    if (c.kind === "founder" || c.busy || !c.visible || c.plan.length || c.path.length || c.wait > 0) return;
    if (now < c.nextIdle) return;
    c.nextIdle = now + 30000 + Math.random() * 90000;
    const seat = seatOf(c.code);
    if (!seat) return;
    if (c.kind === "npc") return this.npcRoutine(c, seat.floor);
    if (c.actual !== "standby") return; // real work: stay at the desk
    if (Math.random() < 0.55) {
      const tea = TEA_POINT[seat.floor];
      c.busy = true;
      c.plan = [{ t: "walk", to: tea }, { t: "wait", ms: 6000 + Math.random() * 6000, bubble: "☕", pose: "stand" }, { t: "walk", to: seat }, { t: "sit" }, { t: "call", fn: () => { c.busy = false; } }];
    }
  }

  private randomTileIn(roomId: string): Pt | null {
    const r = roomById(roomId)!;
    const g = this.grids.get(r.floor)!;
    for (let i = 0; i < 20; i++) {
      const x = r.x + Math.floor(Math.random() * r.w), y = r.y + Math.floor(Math.random() * r.h);
      if (g.walkable(x, y)) return { x, y };
    }
    return null;
  }

  private npcRoutine(c: Char, home: number) {
    const done = { t: "call" as const, fn: () => { c.busy = false; } };
    c.busy = true;
    if (c.code === "AI-032") { // BUBBLE — cleans rooms floor by floor
      const target = (c.floor + 1) % 4;
      const rooms = ROOMS.filter((r) => r.floor === target).sort(() => Math.random() - 0.5).slice(0, 3);
      const steps: Step[] = c.floor === target ? [] : [{ t: "walk", to: LOBBY }, { t: "elevator", floor: target }];
      for (const r of rooms) { const p = this.randomTileIn(r.id); if (p) steps.push({ t: "walk", to: p }, { t: "wait", ms: 5000, bubble: "✨", prop: "🧹", pose: "stand" }); }
      c.plan = [...steps, done];
      c.nextIdle = performance.now() + 4000;
    } else if (c.code === "AI-033") { // GUARDIAN — patrols the ground floor
      const pts = [ENTRANCE, { x: 4, y: 10 }, { x: 25, y: 11 }, { x: 15, y: 4 }];
      c.plan = [...(c.floor !== 0 ? [{ t: "walk", to: LOBBY } as Step, { t: "elevator", floor: 0 } as Step] : []),
        ...pts.flatMap((p): Step[] => [{ t: "walk", to: p }, { t: "wait", ms: 2500, pose: "stand" }]), { t: "walk", to: seatOf(c.code)! }, { t: "sit" }, done];
      c.nextIdle = performance.now() + 20000;
    } else if (c.code === "AI-031") { // COCO — serves coffee
      const table = this.randomTileIn("g_cafe");
      c.plan = [{ t: "walk", to: { x: 22, y: 3 } }, { t: "wait", ms: 3000, bubble: "☕", pose: "stand" }, ...(table ? [{ t: "walk", to: table } as Step, { t: "wait", ms: 2000, pose: "stand" } as Step] : []), { t: "walk", to: seatOf(c.code)! }, { t: "sit" }, done];
    } else { // MOCHI — greets
      c.plan = [{ t: "wait", ms: 2500, bubble: "👋", pose: "sit" }, done];
    }
    void home;
  }

  private step(c: Char, dt: number, now: number) {
    if (c.temp && now > c.temp.until) c.temp = undefined;
    if (c.path.length) {
      const n = c.path[0];
      const speed = (c.kind === "founder" ? 3.6 : 2.4) * dt / 1000;
      const dx = n.x - c.x, dy = n.y - c.y, d = Math.hypot(dx, dy);
      c.pose = "walk";
      if (d <= speed) { c.x = n.x; c.y = n.y; c.path.shift(); if (c.kind === "founder" && !c.path.length) this.checkRoom(); }
      else { c.x += (dx / d) * speed; c.y += (dy / d) * speed; }
      return;
    }
    if (c.wait > 0) { c.wait -= dt; return; }
    const s = c.plan.shift();
    if (!s) { if (c.pose === "walk") c.pose = "stand"; return; }
    switch (s.t) {
      case "walk": {
        const p = findPath(c.floor, { x: Math.round(c.x), y: Math.round(c.y) }, s.to, this.grids.get(c.floor)!);
        if (p) c.path = p; else { c.x = s.to.x; c.y = s.to.y; }
        break;
      }
      case "elevator":
        c.visible = false; c.wait = 1400;
        c.plan.unshift({ t: "call", fn: () => { c.floor = s.floor; c.x = LOBBY.x; c.y = LOBBY.y; c.visible = true; } });
        break;
      case "wait":
        c.wait = s.ms; c.pose = s.pose ?? "stand";
        if (s.bubble || s.prop) c.temp = { icon: s.bubble ?? "", prop: s.prop, until: now + s.ms };
        break;
      case "sit": c.pose = "sit"; break;
      case "hide": c.visible = false; c.busy = false; { const seat = seatOf(c.code); if (seat) { c.floor = seat.floor; c.x = seat.x; c.y = seat.y; } } break;
      case "call": s.fn(); break;
    }
  }

  private checkRoom() {
    const f = this.chars.get("FOUNDER")!;
    const r = regionAt(f.floor, Math.round(f.x), Math.round(f.y));
    this.setRoom(r && r !== "corridor" ? r : null);
  }
  private setRoom(r: string | null) { if (r !== this.currentRoom) { this.currentRoom = r; this.opt.onRoom(r); } }

  private founderKeys() {
    const f = this.chars.get("FOUNDER")!;
    if (f.path.length || !this.keys.size) return;
    const k = this.keys;
    const d = k.has("arrowup") || k.has("w") ? [0, -1] : k.has("arrowdown") || k.has("s") ? [0, 1] : k.has("arrowleft") || k.has("a") ? [-1, 0] : k.has("arrowright") || k.has("d") ? [1, 0] : null;
    if (!d) return;
    const x = Math.round(f.x), y = Math.round(f.y);
    if (this.grids.get(f.floor)!.canStep(x, y, x + d[0], y + d[1])) { f.plan = []; f.path = [{ x: x + d[0], y: y + d[1] }]; }
  }

  // ------------------------------------------------------------------ loop & drawing
  private loop = (t: number) => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(100, t - (this.last || t));
    this.last = t;
    this.frame++;
    this.founderKeys();
    for (const c of this.chars.values()) { this.step(c, dt, t); this.idle(c, t); }
    if (this.opt.perf && this.frame % 2) return; // ~30 fps on phones
    this.draw(t);
  };

  private resize() {
    const r = this.canvas.parentElement!.getBoundingClientRect();
    this.dpr = this.opt.perf ? 1 : Math.min(2, window.devicePixelRatio || 1);
    const first = this.w === 0;
    this.w = Math.max(200, r.width); this.h = Math.max(240, r.height);
    this.canvas.width = Math.round(this.w * this.dpr); this.canvas.height = Math.round(this.h * this.dpr);
    this.canvas.style.width = `${this.w}px`; this.canvas.style.height = `${this.h}px`;
    this.staticCache = null;
    if (!first) this.fit();
  }

  private toScreen(wx: number, wy: number) { return { x: wx * this.zoom + this.ox, y: wy * this.zoom + this.oy }; }
  private toWorld(sx: number, sy: number) { return { x: (sx - this.ox) / this.zoom, y: (sy - this.oy) / this.zoom }; }
  private tileAt(sx: number, sy: number) {
    const w = this.toWorld(sx, sy);
    const a = w.x / (TW / 2), b = w.y / (TH / 2);
    return { x: Math.floor((a + b) / 2), y: Math.floor((b - a) / 2) };
  }

  private night() { return this.hour >= 19 || this.hour < 7; }

  private draw(now: number) {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    // backdrop
    const g = ctx.createLinearGradient(0, 0, 0, this.canvas.height);
    g.addColorStop(0, this.night() ? "#1d2433" : "#eef1ec"); g.addColorStop(1, this.night() ? "#2a3245" : "#e3e8df");
    ctx.fillStyle = g; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    this.drawStatic(now);
    ctx.setTransform(this.dpr * this.zoom, 0, 0, this.dpr * this.zoom, this.dpr * this.ox, this.dpr * this.oy);

    // live monitors for real work
    for (const c of this.chars.values()) {
      if (c.kind !== "agent" || !c.visible || c.floor !== this.floor) continue;
      const seat = seatOf(c.code);
      if (!seat || c.actual === "standby") continue;
      const p = iso(seat.desk.x + 0.5, seat.desk.y + 0.5);
      ctx.fillStyle = c.actual === "error" ? "rgba(220,70,70,0.55)" : "rgba(120,200,255,0.45)";
      ctx.beginPath(); ctx.ellipse(p.x, p.y - 20, 12, 6, 0, 0, Math.PI * 2); ctx.fill();
    }

    const list = [...this.chars.values()].filter((c) => c.visible && c.floor === this.floor).sort((a, b) => a.x + a.y - (b.x + b.y));
    for (const c of list) {
      this.drawChar(c, now);
      if (c.pose === "sit" && c.kind !== "founder") { const seat = seatOf(c.code); if (seat && Math.round(c.x) === seat.x && Math.round(c.y) === seat.y) this.drawDeskFront(seat.desk.x, seat.desk.y, seat.room); }
      if (c.kind === "founder" && c.pose === "sit" && c.floor === FOUNDER_SEAT.floor) this.drawDeskFront(FOUNDER_SEAT.x, FOUNDER_SEAT.y + 1, "f3_founder", 2);
    }
    for (const c of list) { this.drawName(c); this.drawBubble(c, now); }

    if (this.night()) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = "rgba(20,28,60,0.16)"; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height); }
  }

  // ---- static layer (floor, walls, furniture), cached per floor & zoom
  private drawStatic(now: number) {
    const ctx = this.ctx;
    const want = Math.min(2.5, Math.max(0.5, this.zoom * this.dpr));
    const key = `${this.floor}|${this.night()}|${[...this.deskLabels.keys()].join(",")}|${this.opt.loc}`;
    const settled = now - this.lastZoomAt > 160;
    if (!this.staticCache || this.staticCache.key !== key || (settled && Math.abs(this.staticCache.scale - want) / want > 0.12)) {
      const scale = this.staticCache && this.staticCache.key === key && !settled ? this.staticCache.scale : want;
      this.staticCache = { key, scale, canvas: this.renderStatic(scale) };
    }
    const s = this.staticCache;
    const minX = -GRID_H * (TW / 2) - 60, minY = -140;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.drawImage(s.canvas, this.ox + minX * this.zoom, this.oy + minY * this.zoom, s.canvas.width / s.scale * this.zoom, s.canvas.height / s.scale * this.zoom);
  }

  private renderStatic(scale: number) {
    const minX = -GRID_H * (TW / 2) - 60, minY = -140;
    const wW = (GRID_W + GRID_H) * (TW / 2) + 120, wH = (GRID_W + GRID_H) * (TH / 2) + 220;
    const cv = document.createElement("canvas");
    cv.width = Math.ceil(wW * scale); cv.height = Math.ceil(wH * scale);
    const ctx = cv.getContext("2d")!;
    ctx.setTransform(scale, 0, 0, scale, -minX * scale, -minY * scale);
    const f = this.floor;

    // building slab
    const slab = [iso(1, 1), iso(GRID_W - 1, 1), iso(GRID_W - 1, GRID_H - 1), iso(1, GRID_H - 1)];
    ctx.fillStyle = "rgba(0,0,0,0.10)";
    ctx.beginPath(); slab.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y + 14) : ctx.moveTo(p.x, p.y + 14))); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#cfc8bb";
    ctx.beginPath(); ctx.moveTo(slab[3].x, slab[3].y); ctx.lineTo(slab[2].x, slab[2].y); ctx.lineTo(slab[2].x, slab[2].y + 10); ctx.lineTo(slab[3].x, slab[3].y + 10); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#bdb5a7";
    ctx.beginPath(); ctx.moveTo(slab[1].x, slab[1].y); ctx.lineTo(slab[2].x, slab[2].y); ctx.lineTo(slab[2].x, slab[2].y + 10); ctx.lineTo(slab[1].x, slab[1].y + 10); ctx.closePath(); ctx.fill();

    // floor tiles
    for (let y = 0; y < GRID_H; y++) for (let x = 0; x < GRID_W; x++) {
      const r = regionAt(f, x, y);
      if (!r) continue;
      const room = r === "corridor" ? null : roomById(r)!;
      let col = room ? room.color : "#f6f3ec";
      if (room?.kind === "garden") col = (x + y) % 2 ? "#c4dcb6" : "#cbe2bd";
      else if ((x + y) % 2) col = shade(col.startsWith("#") ? col : "#f6f3ec", 0.975);
      this.tile(ctx, x, y, col);
    }
    // outer glass façade on the back edges
    ctx.lineWidth = 1;
    for (let x = 1; x < GRID_W - 1; x++) this.wall(ctx, x, 1, x + 1, 1, 46, "rgba(200,225,235,0.35)", "rgba(140,170,185,0.6)");
    for (let y = 1; y < GRID_H - 1; y++) this.wall(ctx, 1, y, 1, y + 1, 46, "rgba(200,225,235,0.30)", "rgba(140,170,185,0.6)");

    // room labels
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const r of ROOMS.filter((r) => r.floor === f)) {
      const p = iso(r.x + r.w / 2, r.y + r.h - 0.9);
      ctx.font = "600 11px system-ui, sans-serif";
      ctx.fillStyle = "rgba(70,60,45,0.55)";
      ctx.fillText(this.opt.loc === "zh" ? r.name_zh : r.name, p.x, p.y);
    }

    // walls (interior partitions), furniture and elevator, depth-sorted
    type D = { d: number; fn: () => void };
    const items: D[] = [];
    for (const r of ROOMS.filter((r) => r.floor === f)) {
      if (r.kind === "garden") continue;
      const back = r.y === 12; // bottom rooms: door on their back (top) edge
      for (let x = r.x; x < r.x + r.w; x++) {
        const topDoor = back && x === r.door.x, botDoor = !back && x === r.door.x;
        if (!topDoor && r.y > 1) items.push({ d: x + r.y - 0.6, fn: () => this.wall(ctx, x, r.y, x + 1, r.y, 30, "rgba(255,255,255,0.32)", "rgba(150,160,165,0.7)") });
        if (!botDoor) items.push({ d: x + r.y + r.h - 0.4, fn: () => this.wall(ctx, x, r.y + r.h, x + 1, r.y + r.h, 8, "rgba(255,255,255,0.5)", "rgba(150,160,165,0.7)") });
      }
      for (let y = r.y; y < r.y + r.h; y++) {
        if (r.x > 1) items.push({ d: r.x + y - 0.6, fn: () => this.wall(ctx, r.x, y, r.x, y + 1, 30, "rgba(255,255,255,0.32)", "rgba(150,160,165,0.7)") });
        items.push({ d: r.x + r.w + y - 0.4, fn: () => this.wall(ctx, r.x + r.w, y, r.x + r.w, y + 1, 8, "rgba(255,255,255,0.5)", "rgba(150,160,165,0.7)") });
      }
    }
    for (const o of OBJECTS.filter((o) => o.floor === f)) items.push({ d: o.x + o.w - 1 + o.y + o.h - 1, fn: () => this.object(ctx, o) });
    items.push({ d: ELEVATOR.x + ELEVATOR.y + 2, fn: () => this.elevator(ctx) });
    items.sort((a, b) => a.d - b.d).forEach((i) => i.fn());

    // empty / off-shift desk name plates
    ctx.font = "600 9px system-ui, sans-serif";
    for (const [code, l] of this.deskLabels) {
      const s = SEATS.find((x) => x.code === code);
      if (!s || s.floor !== f) continue;
      const p = iso(s.desk.x + 0.5, s.desk.y + 0.5);
      const w = ctx.measureText(l.text).width + 8;
      ctx.fillStyle = "rgba(255,255,255,0.85)"; ctx.strokeStyle = "rgba(0,0,0,0.12)";
      this.roundRect(ctx, p.x - w / 2, p.y - 34, w, 13, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#8a8378"; ctx.fillText(l.text, p.x, p.y - 27.5);
    }
    return cv;
  }

  private tile(ctx: CanvasRenderingContext2D, x: number, y: number, fill: string) {
    const a = iso(x, y), b = iso(x + 1, y), c = iso(x + 1, y + 1), d = iso(x, y + 1);
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.035)"; ctx.stroke();
  }
  private wall(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, h: number, fill: string, line: string) {
    const a = iso(x0, y0), b = iso(x1, y1);
    ctx.fillStyle = fill; ctx.strokeStyle = line;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(b.x, b.y - h); ctx.lineTo(a.x, a.y - h); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(a.x, a.y - h); ctx.lineTo(b.x, b.y - h); ctx.stroke();
  }
  /** iso box covering tiles [x, x+w) × [y, y+d), height h */
  private box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, d: number, h: number, top: string, z = 0) {
    const p = (cx: number, cy: number, cz: number) => { const q = iso(cx, cy); return { x: q.x, y: q.y - cz }; };
    const t = [p(x, y, z + h), p(x + w, y, z + h), p(x + w, y + d, z + h), p(x, y + d, z + h)];
    const poly = (pts: Pt[], fill: string) => { ctx.fillStyle = fill; ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.closePath(); ctx.fill(); };
    poly([p(x, y + d, z), p(x + w, y + d, z), t[2], t[3]], shade(top, 0.82));
    poly([p(x + w, y, z), p(x + w, y + d, z), t[2], t[1]], shade(top, 0.7));
    poly(t, top);
  }
  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  private object(ctx: CanvasRenderingContext2D, o: Obj) {
    const c = (x: number, y: number) => iso(x, y);
    switch (o.kind) {
      case "desk": {
        this.box(ctx, o.x + 0.05, o.y + 0.15, o.w - 0.1, 0.7, 16, "#c9a77c");
        // monitor (back faces the viewer side of the seat)
        const m = c(o.x + 0.5, o.y + 0.35);
        ctx.fillStyle = "#2f343b"; ctx.fillRect(m.x - 9, m.y - 31, 18, 12);
        ctx.fillStyle = "#555c66"; ctx.fillRect(m.x - 1.5, m.y - 19, 3, 4);
        if (o.owner === "FOUNDER") { const q = c(o.x + 1.5, o.y + 0.5); ctx.font = "10px system-ui"; ctx.fillText("🪴", q.x, q.y - 22); }
        break;
      }
      case "counter": this.box(ctx, o.x, o.y + 0.1, o.w, 0.8, 18, "#e8e1d4"); break;
      case "monitor_wall": {
        this.box(ctx, o.x + 0.1, o.y + 0.1, Math.max(0.6, o.w - 0.2), o.h - 0.2, 14, "#5c6470");
        const m = c(o.x + 0.5, o.y + o.h / 2);
        ctx.fillStyle = "#7fd0e8"; ctx.fillRect(m.x - 10, m.y - 30, 20, 10);
        break;
      }
      case "chair": {
        const m = c(o.x + 0.5, o.y + 0.5);
        ctx.fillStyle = "rgba(0,0,0,0.08)"; ctx.beginPath(); ctx.ellipse(m.x, m.y, 9, 4.5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#4a4f57"; ctx.beginPath(); ctx.ellipse(m.x, m.y - 8, 8, 4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(m.x - 7, m.y - 22, 14, 10);
        break;
      }
      case "table": this.box(ctx, o.x + 0.1, o.y + 0.1, o.w - 0.2, o.h - 0.2, 14, "#d8c3a2"); break;
      case "sofa": this.box(ctx, o.x + 0.05, o.y + 0.1, o.w - 0.1, 0.8, 10, "#8fa59a"); this.box(ctx, o.x + 0.05, o.y + 0.1, o.w - 0.1, 0.25, 8, "#7f978b", 10); break;
      case "plant": {
        const m = c(o.x + 0.5, o.y + 0.5);
        ctx.fillStyle = "#b9845a"; ctx.fillRect(m.x - 5, m.y - 10, 10, 9);
        ctx.fillStyle = "#5f9a5f"; ctx.beginPath(); ctx.arc(m.x, m.y - 18, 9, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#77b26f"; ctx.beginPath(); ctx.arc(m.x - 3, m.y - 21, 5, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case "tree": {
        const m = c(o.x + 0.5, o.y + 0.5);
        ctx.fillStyle = "#8a6a48"; ctx.fillRect(m.x - 2.5, m.y - 22, 5, 22);
        ctx.fillStyle = "#4f8f55"; ctx.beginPath(); ctx.arc(m.x, m.y - 32, 15, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#68a96a"; ctx.beginPath(); ctx.arc(m.x - 5, m.y - 37, 8, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case "fountain": {
        this.box(ctx, o.x + 0.2, o.y + 0.2, o.w - 0.4, o.h - 0.4, 8, "#c9cfd2");
        const m = c(o.x + o.w / 2, o.y + o.h / 2);
        ctx.fillStyle = "#8ec5dd"; ctx.beginPath(); ctx.ellipse(m.x, m.y - 9, 34, 17, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#e8f4f8"; ctx.fillRect(m.x - 2, m.y - 26, 4, 16);
        break;
      }
      case "bench": this.box(ctx, o.x + 0.1, o.y + 0.25, o.w - 0.2, 0.5, 7, "#b08a63"); break;
      case "coffee": this.box(ctx, o.x + 0.2, o.y + 0.2, 0.6, 0.6, 22, "#3f3a36"); { const m = c(o.x + 0.5, o.y + 0.5); ctx.fillStyle = "#e05a3a"; ctx.fillRect(m.x - 3, m.y - 20, 6, 3); } break;
      case "tea": this.box(ctx, o.x + 0.15, o.y + 0.15, 0.7, 0.7, 14, "#e9e2d5"); { const m = c(o.x + 0.5, o.y + 0.5); ctx.font = "11px system-ui"; ctx.textAlign = "center"; ctx.fillText("☕", m.x, m.y - 18); } break;
      case "fridge": this.box(ctx, o.x + 0.15, o.y + 0.15, 0.7, 0.7, 30, "#f2f4f5"); break;
      case "rack": this.box(ctx, o.x + 0.15, o.y, 0.7, o.h, 34, "#3c4450"); {
        for (let i = 0; i < o.h; i++) { const m = c(o.x + 0.85, o.y + i + 0.5); ctx.fillStyle = i % 2 ? "#5fe08a" : "#62b8f0"; ctx.fillRect(m.x - 1, m.y - 26, 3, 2); ctx.fillRect(m.x - 1, m.y - 18, 3, 2); }
      } break;
      case "whiteboard": this.box(ctx, o.x, o.y, 0.15, o.h, 30, "#ffffff", 6); break;
      case "tv": this.box(ctx, o.x + 0.85, o.y, 0.15, o.h, 22, "#26292e", 10); break;
      case "shelf": this.box(ctx, o.x + 0.1, o.y, 0.6, o.h, 30, "#a88b6a"); break;
    }
  }

  private elevator(ctx: CanvasRenderingContext2D) {
    this.box(ctx, ELEVATOR.x, ELEVATOR.y, ELEVATOR.w, ELEVATOR.h, 52, "#d9dde1");
    const a = iso(ELEVATOR.x + 0.35, ELEVATOR.y + ELEVATOR.h), b = iso(ELEVATOR.x + ELEVATOR.w - 0.35, ELEVATOR.y + ELEVATOR.h);
    ctx.fillStyle = "#aeb6bd";
    ctx.beginPath(); ctx.moveTo(a.x, a.y - 2); ctx.lineTo(b.x, b.y - 2); ctx.lineTo(b.x, b.y - 38); ctx.lineTo(a.x, a.y - 38); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#8b949c"; ctx.beginPath(); const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; ctx.moveTo(m.x, m.y - 2); ctx.lineTo(m.x, m.y - 38); ctx.stroke();
    ctx.fillStyle = "#2f343b"; ctx.font = "bold 9px system-ui"; ctx.textAlign = "center";
    ctx.fillText(this.floor === 0 ? "G" : String(this.floor), m.x, m.y - 44);
  }

  private drawDeskFront(x: number, y: number, _room: string, w = 1) {
    // redraw the desk so it sits in front of the seated character
    this.object(this.ctx, { kind: "desk", floor: this.floor, x, y, w, h: 1, blocks: true, owner: w > 1 ? "FOUNDER" : undefined });
  }

  private drawChar(c: Char, now: number) {
    const ctx = this.ctx;
    const p = iso(c.x + 0.5, c.y + 0.5);
    const h = hash(c.code);
    const sit = c.pose === "sit";
    const walk = c.pose === "walk";
    const bob = walk ? Math.abs(Math.sin(now / 110 + c.phase)) * 2 : Math.sin(now / 700 + c.phase) * 0.6;
    const base = p.y - (sit ? 8 : 0);
    const sel = this.selected === c.id, hov = this.hover === c.id;
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(CS, CS); ctx.translate(-p.x, -p.y);
    // shadow / selection ring
    ctx.fillStyle = sel ? "rgba(201,162,74,0.45)" : "rgba(0,0,0,0.15)";
    ctx.beginPath(); ctx.ellipse(p.x, p.y, sel || hov ? 13 : 10, sel || hov ? 6.5 : 5, 0, 0, Math.PI * 2); ctx.fill();
    // legs
    if (!sit) {
      const s = walk ? Math.sin(now / 110 + c.phase) * 3 : 0;
      ctx.fillStyle = "#3d3f46"; ctx.fillRect(p.x - 5, base - 9 + s * 0.3, 4, 9 - s * 0.3); ctx.fillRect(p.x + 1, base - 9 - s * 0.3, 4, 9 + s * 0.3);
    }
    // body
    const top = base - 26 - bob;
    ctx.fillStyle = c.color; this.roundRect(ctx, p.x - 9, top, 18, 18, 6); ctx.fill();
    ctx.fillStyle = shade(c.color.startsWith("#") ? c.color : "#888888", 0.8); ctx.fillRect(p.x - 1, top + 3, 2, 12);
    // arms: typing when really working at the desk
    const typing = sit && c.kind === "agent" && (c.actual === "working" || c.actual === "reviewing");
    ctx.fillStyle = "#f3d2b6";
    const ay = top + 13 + (typing ? Math.sin(now / 80 + c.phase) * 1.5 : 0);
    ctx.beginPath(); ctx.arc(p.x - 10, ay, 2.6, 0, Math.PI * 2); ctx.arc(p.x + 10, typing ? top + 13 + Math.cos(now / 80 + c.phase) * 1.5 : ay, 2.6, 0, Math.PI * 2); ctx.fill();
    // head
    const hy = top - 9;
    ctx.fillStyle = SKIN[h % SKIN.length]; ctx.beginPath(); ctx.arc(p.x, hy, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c.kind === "founder" ? "#2b2118" : HAIR[h % HAIR.length];
    ctx.beginPath(); ctx.arc(p.x, hy - 2, 10.5, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
    if (h % 3 === 0) { ctx.beginPath(); ctx.arc(p.x - 8, hy + 1, 3.5, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = "#2a2a2a"; ctx.beginPath(); ctx.arc(p.x - 3.5, hy + 1.5, 1.3, 0, Math.PI * 2); ctx.arc(p.x + 3.5, hy + 1.5, 1.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(230,120,120,0.35)"; ctx.beginPath(); ctx.arc(p.x - 6, hy + 5, 2, 0, Math.PI * 2); ctx.arc(p.x + 6, hy + 5, 2, 0, Math.PI * 2); ctx.fill();
    // identity badge
    ctx.font = "10px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(c.kind === "founder" ? "👑" : c.avatar.length <= 4 ? c.avatar : "🙂", p.x + (c.kind === "founder" ? 0 : 9), c.kind === "founder" ? hy - 14 : top + 6);
    // held prop
    const prop = c.temp?.prop ?? (typing ? workProp(c.department) : c.code === "AI-033" ? "🛡️" : undefined);
    if (prop) { ctx.font = "11px system-ui"; ctx.fillText(prop, p.x + 13, top + 10 + Math.sin(now / 300) * 1); }
    ctx.restore();
  }

  private drawName(c: Char) {
    const ctx = this.ctx;
    const p = iso(c.x + 0.5, c.y + 0.5);
    const sel = this.selected === c.id, hov = this.hover === c.id;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    if (this.zoom >= 0.75 || sel || hov) {
      ctx.font = "600 9px system-ui, sans-serif";
      const label = c.kind === "founder" ? this.opt.labels.you : c.name;
      const w = ctx.measureText(label).width + 8;
      ctx.fillStyle = sel ? "#c9a24a" : "rgba(30,30,35,0.72)"; this.roundRect(ctx, p.x - w / 2, p.y + 4, w, 12, 6); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.fillText(label, p.x, p.y + 10.5);
    }
  }

  private drawBubble(c: Char, now: number) {
    const real = c.kind === "agent" ? stateIcon(c.actual) : c.code === "AI-033" && !this.security.ok ? "🚨" : "";
    const icon = c.temp?.icon || real;
    if (!icon) return;
    const ctx = this.ctx;
    const p = iso(c.x + 0.5, c.y + 0.5);
    const y = p.y - ((c.pose === "sit" ? 8 : 0) + 50) * CS - 10 + Math.sin(now / 500 + c.phase) * 1.5;
    ctx.fillStyle = real && !c.temp ? (c.actual === "error" || icon === "🚨" ? "#fde8e8" : c.actual === "waiting_approval" ? "#fff4dc" : "#ffffff") : "rgba(255,255,255,0.9)";
    ctx.strokeStyle = "rgba(0,0,0,0.12)";
    this.roundRect(ctx, p.x - 11, y - 10, 22, 19, 8); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(p.x - 3, y + 9); ctx.lineTo(p.x, y + 13); ctx.lineTo(p.x + 3, y + 9); ctx.fill();
    ctx.font = "12px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = "#000"; ctx.fillText(icon, p.x, y);
  }

  // ------------------------------------------------------------------ input
  private charAt(sx: number, sy: number): Char | null {
    let best: Char | null = null, bd = Infinity;
    for (const c of this.chars.values()) {
      if (!c.visible || c.floor !== this.floor) continue;
      const p = this.toScreen(iso(c.x + 0.5, c.y + 0.5).x, iso(c.x + 0.5, c.y + 0.5).y);
      const dx = sx - p.x, dy = sy - (p.y - 22 * CS * this.zoom);
      if (Math.abs(dx) < 14 * CS * this.zoom + 4 && Math.abs(dy) < 28 * CS * this.zoom + 4) {
        const d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = c; }
      }
    }
    return best;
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
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, p);
    if (this.drag && this.pointers.size) {
      if (this.drag.pinch && this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const f = Math.hypot(a.x - b.x, a.y - b.y) / this.drag.pinch;
        this.zoomAt(this.drag.x, this.drag.y, (this.drag.zoom! * f) / this.zoom);
        return;
      }
      const dx = p.x - this.drag.x, dy = p.y - this.drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 6) this.drag.moved = true;
      if (this.drag.moved) { this.ox = this.drag.ox + dx; this.oy = this.drag.oy + dy; }
      return;
    }
    const c = this.charAt(p.x, p.y);
    this.hover = c?.id ?? null;
    this.canvas.style.cursor = c ? "pointer" : "grab";
  };
  private onLeave = () => { this.hover = null; };
  private onUp = (e: PointerEvent) => {
    const p = this.local(e);
    this.pointers.delete(e.pointerId);
    const d = this.drag;
    if (this.pointers.size) return;
    this.drag = null;
    if (!d || d.moved) return;
    this.click(p.x, p.y);
  };
  private click(sx: number, sy: number) {
    const c = this.charAt(sx, sy);
    if (c) { this.selected = c.id; this.opt.onSelect(c.kind === "founder" ? { type: "founder" } : { type: "agent", id: c.id }); return; }
    const t = this.tileAt(sx, sy);
    // a desk click selects its owner (even when the desk is empty)
    for (const tt of [t, { x: t.x, y: t.y + 1 }, { x: t.x + 1, y: t.y + 1 }]) {
      const desk = OBJECTS.find((o) => o.floor === this.floor && o.owner && o.owner !== "FOUNDER" && tt.x >= o.x && tt.x < o.x + o.w && tt.y >= o.y && tt.y < o.y + o.h && (o.kind === "desk" || o.kind === "counter" || o.kind === "monitor_wall"));
      if (desk) {
        const agent = [...this.chars.values()].find((x) => x.code === desk.owner);
        if (agent) { this.selected = agent.id; this.opt.onSelect({ type: "agent", id: agent.id }); return; }
      }
    }
    const f = this.chars.get("FOUNDER")!;
    const g = this.grids.get(this.floor)!;
    if (f.floor === this.floor && g.walkable(t.x, t.y)) {
      f.plan = [{ t: "walk", to: t }]; f.path = []; f.wait = 0;
      const r = regionAt(this.floor, t.x, t.y);
      if (r && r !== "corridor") this.opt.onSelect({ type: "room", id: r });
      else { this.selected = null; this.opt.onSelect(null); }
    } else if (regionAt(this.floor, t.x, t.y)) {
      const r = regionAt(this.floor, t.x, t.y)!;
      this.opt.onSelect(r !== "corridor" ? { type: "room", id: r } : null);
    }
  }
  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = this.local(e);
    this.zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015));
  };
  private zoomAt(sx: number, sy: number, f: number) {
    const nz = Math.max(0.3, Math.min(2.6, this.zoom * f));
    const w = this.toWorld(sx, sy);
    this.zoom = nz;
    this.ox = sx - w.x * nz; this.oy = sy - w.y * nz;
    this.lastZoomAt = performance.now();
  }
  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    const k = e.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d"].includes(k)) { this.keys.add(k); e.preventDefault(); }
  };
  private onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.key.toLowerCase()); };
  private onVisibility = () => { this.last = 0; };
}
