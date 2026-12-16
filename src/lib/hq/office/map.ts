/**
 * DK AI Headquarters — modular office map (pure data + geometry, no rendering).
 * Every floor is a W×H tile grid: rooms are rectangles with one door onto the corridor,
 * corridors cross at the elevator lobby. Add floors/rooms here; the renderer and
 * pathfinding read only this file.
 */
export const GRID_W = 30;
export const GRID_H = 22;

export type RoomKind =
  | "office" | "division" | "meeting" | "founder" | "reception" | "security" | "facilities"
  | "cafe" | "pantry" | "garden" | "lounge" | "server" | "lab";

export type Room = {
  id: string;
  floor: number;
  name: string;
  name_zh: string;
  kind: RoomKind;
  x: number; y: number; w: number; h: number;
  /** door tile inside the room, on the corridor-facing edge */
  door: { x: number; y: number };
  /** employee codes with a desk in this room (in seat order) */
  desks?: string[];
  department?: string;
  division?: string;
  color: string;
  /** shown on the room panel (e.g. phase notes) */
  note_zh?: string;
};

export type Floor = { n: number; name: string; name_zh: string };

export const FLOORS: Floor[] = [
  { n: 3, name: "Floor 3 · Corporate Management", name_zh: "3 楼 · 企业管理层" },
  { n: 2, name: "Floor 2 · Creative & Technology", name_zh: "2 楼 · 创意与技术" },
  { n: 1, name: "Floor 1 · Business Operations", name_zh: "1 楼 · 业务运营" },
  { n: 0, name: "Floor G · Corporate Campus", name_zh: "G 楼 · 企业园区" },
];

// Quadrants (inclusive tile ranges): corridors are x 14–15 and y 10–11.
const NW = { y: 1, h: 9 }, SW = { y: 12, h: 9 };
const top = (x: number, w: number) => ({ x, y: NW.y, w, h: NW.h, door: { x: x + Math.floor(w / 2), y: NW.y + NW.h - 1 } });
const bottom = (x: number, w: number) => ({ x, y: SW.y, w, h: SW.h, door: { x: x + Math.floor(w / 2), y: SW.y } });

export const ROOMS: Room[] = [
  // ---- Floor G — corporate campus
  { id: "g_reception", floor: 0, name: "Reception", name_zh: "前台接待", kind: "reception", ...top(1, 7), desks: ["AI-030"], department: "facilities", color: "#efe6d6" },
  { id: "g_security", floor: 0, name: "Security Station", name_zh: "保安室", kind: "security", ...top(8, 6), desks: ["AI-033"], department: "facilities", color: "#e2e4ea" },
  { id: "g_cafe", floor: 0, name: "Cafe", name_zh: "咖啡厅", kind: "cafe", ...top(16, 7), desks: ["AI-031"], department: "facilities", color: "#f1e2cf" },
  { id: "g_pantry", floor: 0, name: "Pantry", name_zh: "茶水间", kind: "pantry", ...top(23, 6), color: "#ece4d8" },
  { id: "g_garden", floor: 0, name: "Central Garden", name_zh: "中央花园", kind: "garden", ...bottom(1, 13), color: "#cfe3c4" },
  { id: "g_lounge", floor: 0, name: "Staff Lounge & Rest Area", name_zh: "员工休息区", kind: "lounge", ...bottom(16, 7), color: "#e9e1ee" },
  { id: "g_facilities", floor: 0, name: "Cleaning & Facilities", name_zh: "清洁及设施室", kind: "facilities", ...bottom(23, 6), desks: ["AI-032"], department: "facilities", color: "#e1e8ea" },

  // ---- Floor 1 — business operations
  { id: "f1_school", floor: 1, name: "Dan School Office", name_zh: "Dan School 办公室", kind: "division", ...top(1, 7), desks: ["AI-004"], division: "dan_school", color: "#e3e9f8" },
  { id: "f1_meditate", floor: 1, name: "Dan Meditate Office", name_zh: "Dan Meditate 办公室", kind: "division", ...top(8, 6), desks: ["AI-005"], division: "dan_meditate", color: "#e0f0e8" },
  { id: "f1_service", floor: 1, name: "Dan Service Office", name_zh: "Dan Service 办公室", kind: "division", ...top(16, 7), desks: ["AI-006"], division: "dan_service", color: "#f5e7da" },
  { id: "f1_merch", floor: 1, name: "Dan Merchandise Office", name_zh: "Dan Merchandise 办公室", kind: "division", ...top(23, 6), desks: ["AI-007"], division: "dan_merchandise", color: "#efe5f5" },
  { id: "f1_sales", floor: 1, name: "Sales & Growth", name_zh: "销售增长部", kind: "office", ...bottom(1, 7), desks: ["AI-010", "AI-011", "AI-012"], department: "sales_growth", color: "#f7e4da" },
  { id: "f1_supply", floor: 1, name: "Supply Chain", name_zh: "供应链部", kind: "office", ...bottom(8, 6), desks: ["AI-027", "AI-028"], department: "supply_chain", color: "#efe8da" },
  { id: "f1_cx", floor: 1, name: "Customer Experience", name_zh: "客户服务部", kind: "office", ...bottom(16, 7), desks: ["AI-018", "AI-019", "AI-020"], department: "customer_experience", color: "#dcefef" },
  { id: "f1_meeting", floor: 1, name: "Sales Meeting Room", name_zh: "销售会议室", kind: "meeting", ...bottom(23, 6), color: "#ebe7e0", note_zh: "AI 会议系统在 Phase 3 启用。" },

  // ---- Floor 2 — creative & technology
  { id: "f2_creative", floor: 2, name: "Creative Studio", name_zh: "创意工作室", kind: "office", ...top(1, 13), desks: ["AI-013", "AI-014", "AI-015", "AI-016"], department: "creative_studio", color: "#f6e3ec" },
  { id: "f2_marketing", floor: 2, name: "Marketing Department", name_zh: "营销部", kind: "office", ...top(16, 6), desks: ["AI-017"], department: "creative_studio", color: "#ece6f6" },
  { id: "f2_tech", floor: 2, name: "Technology Department", name_zh: "技术部", kind: "office", ...top(22, 7), desks: ["AI-024"], department: "technology", color: "#e4e8ee" },
  { id: "f2_automation", floor: 2, name: "Automation Control Room", name_zh: "自动化控制室", kind: "lab", ...bottom(1, 7), desks: ["AI-025"], department: "technology", color: "#dfe6ee" },
  { id: "f2_qa", floor: 2, name: "Game Testing Lab", name_zh: "游戏测试室", kind: "lab", ...bottom(8, 6), desks: ["AI-026"], department: "technology", color: "#e6e2f0" },
  { id: "f2_server", floor: 2, name: "Server Room", name_zh: "服务器机房", kind: "server", ...bottom(16, 6), color: "#d9dee6" },
  { id: "f2_meeting", floor: 2, name: "Creative Meeting Room", name_zh: "创意会议室", kind: "meeting", ...bottom(22, 7), color: "#ebe7e0", note_zh: "AI 会议系统在 Phase 3 启用。" },

  // ---- Floor 3 — corporate management
  { id: "f3_founder", floor: 3, name: "Founder Office", name_zh: "Founder 办公室", kind: "founder", ...top(1, 8), color: "#f3ead8" },
  { id: "f3_cos", floor: 3, name: "Chief of Staff Office", name_zh: "总助理办公室", kind: "office", ...top(9, 5), desks: ["AI-001"], department: "executive", color: "#f1e8d6" },
  { id: "f3_exec", floor: 3, name: "Executive Management", name_zh: "管理层办公室", kind: "office", ...top(16, 6), desks: ["AI-002", "AI-003"], department: "executive", color: "#e6ebf2" },
  { id: "f3_board", floor: 3, name: "Boardroom", name_zh: "董事会议室", kind: "meeting", ...top(22, 7), color: "#ebe5da", note_zh: "管理层会议（Phase 3 AI 会议系统）。" },
  { id: "f3_admin", floor: 3, name: "Administration", name_zh: "行政部", kind: "office", ...bottom(1, 6), desks: ["AI-008", "AI-009"], department: "administration", color: "#ece7df" },
  { id: "f3_finance", floor: 3, name: "Finance Department", name_zh: "财务部", kind: "office", ...bottom(7, 7), desks: ["AI-021", "AI-022"], department: "finance", color: "#e1f0e6" },
  { id: "f3_accountant", floor: 3, name: "Accountant Room", name_zh: "会计师室", kind: "office", ...bottom(16, 6), desks: ["AI-023"], department: "finance", color: "#e6efe6" },
  { id: "f3_risk", floor: 3, name: "Risk & Compliance", name_zh: "质量风控部", kind: "office", ...bottom(22, 7), desks: ["AI-029"], department: "quality_risk", color: "#f3e1e1" },
];

/** Elevator occupies x 14–15, y 1–2 on every floor; agents step out at the lobby tile. */
export const ELEVATOR = { x: 14, y: 1, w: 2, h: 2 };
export const LOBBY = { x: 14, y: 3 };
/** Tea point on each office floor (visual coffee breaks). G uses the pantry. */
export const TEA_POINT: Record<number, { x: number; y: number }> = { 1: { x: 15, y: 18 }, 2: { x: 15, y: 18 }, 3: { x: 15, y: 18 }, 0: { x: 25, y: 5 } };
export const ENTRANCE = { x: 14, y: 20 };
export const FOUNDER_SEAT = { floor: 3, x: 4, y: 2 };

export type Obj = {
  kind: "desk" | "chair" | "table" | "sofa" | "plant" | "tree" | "counter" | "coffee" | "rack" | "whiteboard" | "tv" | "shelf" | "fountain" | "bench" | "fridge" | "monitor_wall" | "tea";
  floor: number; x: number; y: number; w: number; h: number;
  blocks: boolean; room?: string; owner?: string; color?: string;
};

export type Seat = { code: string; floor: number; room: string; x: number; y: number; desk: { x: number; y: number } };

/** Seats: the agent sits at (x, y) with the desk on the tile in front (y + 1). Rows of desks two tiles apart. */
export function seatsFor(room: Room): Seat[] {
  const codes = room.desks ?? [];
  const perRow = Math.max(1, Math.floor((room.w - 1) / 2));
  return codes.map((code, i) => {
    const col = i % perRow, row = Math.floor(i / perRow);
    const dx = room.x + 1 + col * 2 + (room.kind === "reception" || room.kind === "security" || room.kind === "cafe" || room.kind === "facilities" ? 1 : 0);
    const dy = room.y + 2 + row * 3;
    // The agent sits behind the desk, facing the viewer (classic isometric office layout).
    return { code, floor: room.floor, room: room.id, x: dx, y: dy, desk: { x: dx, y: dy + 1 } };
  });
}

export const SEATS: Seat[] = ROOMS.flatMap(seatsFor);
export const seatOf = (code: string) => SEATS.find((s) => s.code === code);

/** Furniture, generated per room kind (deterministic). */
export function objectsFor(room: Room): Obj[] {
  const o: Obj[] = [];
  const f = room.floor, R = room.id;
  const add = (kind: Obj["kind"], x: number, y: number, w = 1, h = 1, blocks = true, extra: Partial<Obj> = {}) => o.push({ kind, floor: f, x, y, w, h, blocks, room: R, ...extra });
  const x1 = room.x + room.w - 1, y1 = room.y + room.h - 1;
  for (const s of seatsFor(room)) {
    add(room.kind === "reception" || room.kind === "cafe" ? "counter" : room.kind === "security" ? "monitor_wall" : "desk", s.desk.x, s.desk.y, 1, 1, true, { owner: s.code });
    add("chair", s.x, s.y, 1, 1, false, { owner: s.code });
  }
  switch (room.kind) {
    case "meeting": {
      const tx = room.x + 2, ty = room.y + 2, tw = Math.max(2, room.w - 4), th = Math.max(2, room.h - 5);
      add("table", tx, ty, tw, th);
      add("whiteboard", room.x, room.y + 1, 1, 2);
      add("tv", x1, room.y + 1, 1, 2);
      add("plant", x1, y1 - 1);
      break;
    }
    case "founder":
      add("chair", room.x + 3, room.y + 1, 1, 1, false, { owner: "FOUNDER" });
      add("desk", room.x + 3, room.y + 2, 2, 1, true, { owner: "FOUNDER" });
      add("sofa", room.x + 1, room.y + 6, 3, 1);
      add("table", room.x + 5, room.y + 6, 1, 1);
      add("tv", x1, room.y + 1, 1, 2);
      add("plant", room.x, room.y);
      add("plant", x1, y1 - 1);
      add("shelf", room.x, room.y + 2, 1, 2);
      break;
    case "garden":
      add("fountain", room.x + 5, room.y + 3, 3, 3);
      for (const [dx, dy] of [[1, 1], [11, 1], [1, 7], [11, 7], [3, 4], [9, 4]]) add("tree", room.x + dx, room.y + dy);
      add("bench", room.x + 5, room.y + 7, 3, 1);
      add("bench", room.x + 1, room.y + 4, 1, 1);
      break;
    case "cafe":
      add("coffee", x1, room.y + 1);
      for (const [dx, dy] of [[1, 5], [4, 5], [1, 7], [4, 7]]) add("table", room.x + dx, room.y + dy);
      add("plant", room.x, room.y);
      break;
    case "pantry":
      add("counter", room.x + 1, room.y + 1, 3, 1);
      add("coffee", room.x + 4, room.y + 1);
      add("fridge", x1, room.y + 1);
      add("table", room.x + 2, room.y + 5, 2, 1);
      break;
    case "lounge":
      add("sofa", room.x + 1, room.y + 2, 3, 1);
      add("sofa", room.x + 1, room.y + 6, 3, 1);
      add("table", room.x + 2, room.y + 4, 1, 1);
      add("plant", x1, room.y + 1);
      add("plant", x1, y1);
      add("tv", x1, room.y + 3, 1, 2);
      break;
    case "server":
      for (let i = 0; i < 3; i++) add("rack", room.x + 1 + i * 2, room.y + 3, 1, 4);
      break;
    case "lab":
      add("monitor_wall", x1, room.y + 1, 1, 3);
      add("shelf", room.x, room.y + 5, 1, 2);
      add("plant", x1, y1);
      break;
    case "reception":
      add("sofa", room.x + 1, room.y + 6, 3, 1);
      add("plant", room.x, room.y);
      add("plant", x1, room.y);
      break;
    case "security":
      add("shelf", x1, room.y + 5, 1, 2);
      break;
    case "facilities":
      add("shelf", room.x, room.y + 4, 1, 3);
      add("shelf", x1, room.y + 4, 1, 3);
      break;
    default:
      add("plant", x1, room.y);
      add("plant", room.x, y1);
      if (room.w >= 7) add("whiteboard", room.x, room.y + 1, 1, 2);
      break;
  }
  return o;
}

export const OBJECTS: Obj[] = [
  ...ROOMS.flatMap(objectsFor),
  // corridor décor
  ...[0, 1, 2, 3].flatMap((f): Obj[] => [
    { kind: "plant", floor: f, x: 13, y: 10, w: 1, h: 1, blocks: false },
    { kind: "plant", floor: f, x: 16, y: 11, w: 1, h: 1, blocks: false },
  ]),
  ...[1, 2, 3].map((f): Obj => ({ kind: "tea", floor: f, x: 15, y: 17, w: 1, h: 1, blocks: true })),
];

/** Which room (or corridor) a tile belongs to. */
export function regionAt(floor: number, x: number, y: number): string | null {
  if (x < 0 || y < 0 || x >= GRID_W || y >= GRID_H) return null;
  for (const r of ROOMS) if (r.floor === floor && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return r.id;
  if (x >= 14 && x <= 15 && y >= 1 && y <= 20) return "corridor";
  if (y >= 10 && y <= 11 && x >= 1 && x <= 28) return "corridor";
  return null;
}

export const roomById = (id: string) => ROOMS.find((r) => r.id === id);

/** Walkability with walls on room edges: crossing between regions only through a door. */
export function makeGrid(floor: number) {
  const blocked = new Set<string>();
  for (const ob of OBJECTS) if (ob.floor === floor && ob.blocks) for (let i = 0; i < ob.w; i++) for (let j = 0; j < ob.h; j++) blocked.add(`${ob.x + i},${ob.y + j}`);
  for (let i = 0; i < ELEVATOR.w; i++) for (let j = 0; j < ELEVATOR.h; j++) blocked.add(`${ELEVATOR.x + i},${ELEVATOR.y + j}`);
  const doors = new Set<string>();
  for (const r of ROOMS) if (r.floor === floor) {
    const d = r.door;
    for (const [nx, ny] of [[d.x, d.y + 1], [d.x, d.y - 1], [d.x + 1, d.y], [d.x - 1, d.y]]) {
      if (regionAt(floor, nx, ny) === "corridor") { doors.add(`${d.x},${d.y}|${nx},${ny}`); doors.add(`${nx},${ny}|${d.x},${d.y}`); }
    }
  }
  const walkable = (x: number, y: number) => regionAt(floor, x, y) !== null && !blocked.has(`${x},${y}`);
  const canStep = (ax: number, ay: number, bx: number, by: number) => {
    if (!walkable(bx, by)) return false;
    const ra = regionAt(floor, ax, ay), rb = regionAt(floor, bx, by);
    return ra === rb || doors.has(`${ax},${ay}|${bx},${by}`);
  };
  return { walkable, canStep };
}

/** A* (4-directional). Returns the tiles after `from` up to and including `to`, or null. */
export function findPath(floor: number, from: { x: number; y: number }, to: { x: number; y: number }, grid = makeGrid(floor)) {
  const key = (x: number, y: number) => y * GRID_W + x;
  const start = key(from.x, from.y), goal = key(to.x, to.y);
  if (start === goal) return [];
  if (!grid.walkable(to.x, to.y)) return null;
  const g = new Map<number, number>([[start, 0]]);
  const came = new Map<number, number>();
  const open: { k: number; f: number }[] = [{ k: start, f: 0 }];
  const closed = new Set<number>();
  const h = (k: number) => Math.abs((k % GRID_W) - to.x) + Math.abs(Math.floor(k / GRID_W) - to.y);
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const { k } = open.splice(bi, 1)[0];
    if (k === goal) {
      const path: { x: number; y: number }[] = [];
      for (let c = k; c !== start; c = came.get(c)!) path.unshift({ x: c % GRID_W, y: Math.floor(c / GRID_W) });
      return path;
    }
    if (closed.has(k)) continue;
    closed.add(k);
    const x = k % GRID_W, y = Math.floor(k / GRID_W);
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (!grid.canStep(x, y, nx, ny)) continue;
      const nk = key(nx, ny);
      const ng = g.get(k)! + 1;
      if (ng < (g.get(nk) ?? Infinity)) { g.set(nk, ng); came.set(nk, k); open.push({ k: nk, f: ng + h(nk) }); }
    }
  }
  return null;
}
