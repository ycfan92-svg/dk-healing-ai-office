/**
 * DK AI Headquarters — cutaway tower (side view, all floors visible at once).
 * Pure data + geometry (no rendering): floors are stacked bands, rooms are x-ranges on a floor,
 * a central elevator shaft links every floor, and an outdoor tube slide runs down the right side.
 * Add rooms here; the renderer and the tests read only this file.
 */

// ---- World geometry (pixels in world space)
export const INTERIOR_W = 2000;          // inside walls: x 0 … 2000
export const WALL = 26;                  // facade column thickness
export const FH = 210;                   // floor-to-floor height
export const SLAB = 12;                  // concrete slab between floors
export const ROOF_Y = 170;               // roof deck level (sky + rooftop garden above)
export const FLOOR_DEPTH = 28;           // visible floor band (perspective) at the bottom of each storey
export const ELEV = { x0: 960, x1: 1040, cx: 1000 };
export const SLIDE = { xL: 2052, xR: 2170, door: 1984 };
export const WORLD = { x0: -130, x1: 2290, y0: 20, y1: ROOF_Y + SLAB + 4 * FH + 110 };

/** Top of the interior of floor n (0 = G … 3). */
export const floorTop = (n: number) => ROOF_Y + SLAB + (3 - n) * FH;
/** Walking line (feet) of floor n. */
export const floorBase = (n: number) => floorTop(n) + FH - SLAB;
export const floorAtY = (y: number) => { for (let n = 3; n >= 0; n--) if (y >= floorTop(n) - 4 && y <= floorBase(n) + SLAB) return n; return null; };

export type RoomKind =
  | "office" | "division" | "meeting" | "founder" | "reception" | "security" | "facilities"
  | "cafe" | "pantry" | "garden" | "lounge" | "server" | "lab";

export type Room = {
  id: string;
  floor: number;
  name: string;
  name_zh: string;
  kind: RoomKind;
  x0: number; x1: number;
  /** employee codes with a workstation here (in seat order) */
  desks?: string[];
  department?: string;
  division?: string;
  /** back-wall colour */
  color: string;
  note_zh?: string;
};

export type Floor = { n: number; name: string; name_zh: string };

export const FLOORS: Floor[] = [
  { n: 3, name: "Floor 3 · Corporate Management", name_zh: "3 楼 · 企业管理层" },
  { n: 2, name: "Floor 2 · Creative & Technology", name_zh: "2 楼 · 创意与技术" },
  { n: 1, name: "Floor 1 · Business Operations", name_zh: "1 楼 · 业务运营" },
  { n: 0, name: "Floor G · Lobby & Campus", name_zh: "G 楼 · 大堂与园区" },
];

const MEET_NOTE = "部门会议由自动会议系统按时间表召开（规则模式，不消耗 AI）。开会时与会员工会走进这里。";

export const ROOMS: Room[] = [
  // ---- 3F — corporate management
  { id: "f3_founder", floor: 3, name: "Founder Office", name_zh: "Founder 办公室", kind: "founder", x0: 0, x1: 300, color: "#efe3cc" },
  { id: "f3_cos", floor: 3, name: "Chief of Staff", name_zh: "总助理办公室", kind: "office", x0: 300, x1: 460, desks: ["AI-001"], department: "executive", color: "#ece4d3" },
  { id: "f3_exec", floor: 3, name: "Executive Management", name_zh: "管理层办公室", kind: "office", x0: 460, x1: 700, desks: ["AI-002", "AI-003"], department: "executive", color: "#e2e7ef" },
  { id: "f3_board", floor: 3, name: "Boardroom", name_zh: "董事会议室", kind: "meeting", x0: 700, x1: 960, color: "#e6dfd2", note_zh: MEET_NOTE },
  { id: "f3_admin", floor: 3, name: "Administration", name_zh: "行政部", kind: "office", x0: 1040, x1: 1240, desks: ["AI-008", "AI-009"], department: "administration", color: "#ebe5dc" },
  { id: "f3_finance", floor: 3, name: "Finance Department", name_zh: "财务部", kind: "office", x0: 1240, x1: 1480, desks: ["AI-021", "AI-022"], department: "finance", color: "#dcece2" },
  { id: "f3_accountant", floor: 3, name: "Accountant Room", name_zh: "会计师室", kind: "office", x0: 1480, x1: 1640, desks: ["AI-023"], department: "finance", color: "#e3ede3" },
  { id: "f3_risk", floor: 3, name: "Risk & Compliance", name_zh: "质量风控部", kind: "office", x0: 1640, x1: 1830, desks: ["AI-029"], department: "quality_risk", color: "#f0dfdf" },
  { id: "f3_pantry", floor: 3, name: "Pantry · Slide entrance", name_zh: "茶水间 · 滑梯入口", kind: "pantry", x0: 1830, x1: 2000, color: "#f2e8d8" },

  // ---- 2F — creative & technology
  { id: "f2_creative", floor: 2, name: "Creative Studio", name_zh: "创意工作室", kind: "office", x0: 0, x1: 400, desks: ["AI-013", "AI-014", "AI-015", "AI-016"], department: "creative_studio", color: "#f4e0ea" },
  { id: "f2_marketing", floor: 2, name: "Marketing", name_zh: "营销部", kind: "office", x0: 400, x1: 560, desks: ["AI-017"], department: "creative_studio", color: "#e9e2f4" },
  { id: "f2_tech", floor: 2, name: "Technology", name_zh: "技术部", kind: "office", x0: 560, x1: 760, desks: ["AI-024"], department: "technology", color: "#e0e6ee" },
  { id: "f2_meeting", floor: 2, name: "Creative Meeting Room", name_zh: "创意会议室", kind: "meeting", x0: 760, x1: 960, color: "#e8e2d8", note_zh: MEET_NOTE },
  { id: "f2_automation", floor: 2, name: "Automation Control", name_zh: "自动化控制室", kind: "lab", x0: 1040, x1: 1240, desks: ["AI-025"], department: "technology", color: "#d9e2ec" },
  { id: "f2_qa", floor: 2, name: "Game Testing Lab", name_zh: "游戏测试室", kind: "lab", x0: 1240, x1: 1420, desks: ["AI-026"], department: "technology", color: "#e3def0" },
  { id: "f2_server", floor: 2, name: "Server Room", name_zh: "服务器机房", kind: "server", x0: 1420, x1: 1600, color: "#d3d9e2" },
  { id: "f2_lounge", floor: 2, name: "Chill Zone", name_zh: "休息区", kind: "lounge", x0: 1600, x1: 1830, color: "#e6dff0" },
  { id: "f2_pantry", floor: 2, name: "Pantry · Slide", name_zh: "茶水间 · 滑梯", kind: "pantry", x0: 1830, x1: 2000, color: "#f2e8d8" },

  // ---- 1F — business operations
  { id: "f1_school", floor: 1, name: "Dan School", name_zh: "Dan School 办公室", kind: "division", x0: 0, x1: 180, desks: ["AI-004"], division: "dan_school", color: "#e0e7f7" },
  { id: "f1_meditate", floor: 1, name: "Dan Meditate", name_zh: "Dan Meditate 办公室", kind: "division", x0: 180, x1: 360, desks: ["AI-005"], division: "dan_meditate", color: "#dcefe5" },
  { id: "f1_service", floor: 1, name: "Dan Service", name_zh: "Dan Service 办公室", kind: "division", x0: 360, x1: 540, desks: ["AI-006"], division: "dan_service", color: "#f4e4d6" },
  { id: "f1_merch", floor: 1, name: "Dan Merchandise", name_zh: "Dan Merchandise 办公室", kind: "division", x0: 540, x1: 720, desks: ["AI-007"], division: "dan_merchandise", color: "#ece1f4" },
  { id: "f1_meeting", floor: 1, name: "Sales Meeting Room", name_zh: "销售会议室", kind: "meeting", x0: 720, x1: 960, color: "#e8e2d8", note_zh: MEET_NOTE },
  { id: "f1_sales", floor: 1, name: "Sales & Growth", name_zh: "销售增长部", kind: "office", x0: 1040, x1: 1300, desks: ["AI-010", "AI-011", "AI-012"], department: "sales_growth", color: "#f5e1d6" },
  { id: "f1_supply", floor: 1, name: "Supply Chain", name_zh: "供应链部", kind: "office", x0: 1300, x1: 1480, desks: ["AI-027", "AI-028"], department: "supply_chain", color: "#ece5d6" },
  { id: "f1_cx", floor: 1, name: "Customer Experience", name_zh: "客户服务部", kind: "office", x0: 1480, x1: 1830, desks: ["AI-018", "AI-019", "AI-020"], department: "customer_experience", color: "#d8ecec" },
  { id: "f1_pantry", floor: 1, name: "Pantry · Slide", name_zh: "茶水间 · 滑梯", kind: "pantry", x0: 1830, x1: 2000, color: "#f2e8d8" },

  // ---- G — lobby & campus
  { id: "g_reception", floor: 0, name: "Reception", name_zh: "前台接待", kind: "reception", x0: 0, x1: 300, desks: ["AI-030"], department: "facilities", color: "#efe5d4" },
  { id: "g_security", floor: 0, name: "Security", name_zh: "保安室", kind: "security", x0: 300, x1: 480, desks: ["AI-033"], department: "facilities", color: "#dfe2e9" },
  { id: "g_garden", floor: 0, name: "Atrium Garden", name_zh: "中庭花园", kind: "garden", x0: 480, x1: 960, color: "#d4e7cb" },
  { id: "g_cafe", floor: 0, name: "Cafe", name_zh: "咖啡厅", kind: "cafe", x0: 1040, x1: 1340, desks: ["AI-031"], department: "facilities", color: "#f0dfca" },
  { id: "g_lounge", floor: 0, name: "Staff Lounge", name_zh: "员工休息区", kind: "lounge", x0: 1340, x1: 1600, color: "#e7deed" },
  { id: "g_facilities", floor: 0, name: "Cleaning & Facilities", name_zh: "清洁及设施室", kind: "facilities", x0: 1600, x1: 1830, desks: ["AI-032"], department: "facilities", color: "#dde6e9" },
  { id: "g_pantry", floor: 0, name: "Pantry · Slide exit", name_zh: "茶水间 · 滑梯出口", kind: "pantry", x0: 1830, x1: 2000, color: "#f2e8d8" },
];

export const roomById = (id: string) => ROOMS.find((r) => r.id === id);
/** Room at a point on a floor (null in the elevator shaft). */
export const roomAt = (floor: number, x: number) => ROOMS.find((r) => r.floor === floor && x >= r.x0 && x < r.x1) ?? null;
export const pantryOf = (floor: number) => ROOMS.find((r) => r.floor === floor && r.kind === "pantry")!;

/** A workstation: the agent sits at x facing the viewer, with the desk in front. */
export type Seat = { code: string; floor: number; room: string; x: number };

const STATION = 84;
export function seatsFor(room: Room): Seat[] {
  const codes = room.desks ?? [];
  if (!codes.length) return [];
  const w = room.x1 - room.x0;
  // Leave space for the room's own furniture on the right of service rooms.
  const usable = room.kind === "office" || room.kind === "division" || room.kind === "lab" ? w - 40 : Math.min(w - 40, STATION * codes.length);
  const slot = usable / codes.length;
  return codes.map((code, i) => ({ code, floor: room.floor, room: room.id, x: Math.round(room.x0 + 20 + slot * i + slot / 2) }));
}
export const SEATS: Seat[] = ROOMS.flatMap(seatsFor);
export const seatOf = (code: string) => SEATS.find((s) => s.code === code);

export const FOUNDER_SEAT = { floor: 3, x: 150 };

/** Meeting room seats: back row (behind the table, facing the viewer) then front row (back to the viewer). */
export function meetingSeats(room: Room) {
  const t0 = room.x0 + 30, t1 = room.x1 - 30;
  const n = Math.max(3, Math.floor((t1 - t0) / 28));
  const xs = Array.from({ length: n }, (_, i) => Math.round(t0 + ((t1 - t0) * (i + 0.5)) / n));
  return [...xs.map((x) => ({ x, row: "back" as const })), ...xs.map((x) => ({ x, row: "front" as const }))];
}
export const meetingTable = (room: Room) => ({ x0: room.x0 + 24, x1: room.x1 - 24 });

/**
 * Outdoor tube slide: zig-zags down the right side of the tower. There is an entrance in every
 * floor's pantry (x = SLIDE.door) and the exit is in the G pantry.
 */
export function slidePath() {
  const pts: { x: number; y: number }[] = [];
  for (let k = 0; k <= 6; k++) pts.push({ x: k % 2 === 0 ? SLIDE.xL : SLIDE.xR, y: floorBase(3) - 16 + (k * FH) / 2 });
  return pts;
}
/** Index of the slide point at floor n (entry / exit). */
export const slideIndex = (n: number) => (3 - n) * 2;

/** Decorative furniture placed against the back wall (static layer). */
export type Decor = { kind: string; floor: number; x: number; w: number; room: string };
