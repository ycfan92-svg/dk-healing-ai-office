import { describe, expect, it } from "vitest";
import { findPath, FLOORS, FOUNDER_SEAT, LOBBY, makeGrid, OBJECTS, regionAt, ROOMS, SEATS, TEA_POINT } from "@/lib/hq/office/map";
import { officeState, onShift } from "@/lib/hq/office/state";

describe("virtual office map", () => {
  it("gives every AI employee (AI-001…AI-033) exactly one desk", () => {
    const codes = SEATS.map((s) => s.code).sort();
    expect(codes).toEqual(Array.from({ length: 33 }, (_, i) => `AI-${String(i + 1).padStart(3, "0")}`));
  });

  it("keeps rooms inside the grid and apart from corridors", () => {
    for (const r of ROOMS) {
      for (let x = r.x; x < r.x + r.w; x++) for (let y = r.y; y < r.y + r.h; y++) expect(regionAt(r.floor, x, y), `${r.id} ${x},${y}`).toBe(r.id);
      expect(regionAt(r.floor, r.door.x, r.door.y)).toBe(r.id);
    }
  });

  it("can walk from the elevator to every seat, door and tea point", () => {
    for (const f of FLOORS) {
      const grid = makeGrid(f.n);
      for (const s of SEATS.filter((s) => s.floor === f.n)) expect(findPath(f.n, LOBBY, s, grid), `${s.code}`).not.toBeNull();
      for (const r of ROOMS.filter((r) => r.floor === f.n)) expect(findPath(f.n, LOBBY, r.door, grid), r.id).not.toBeNull();
      expect(findPath(f.n, LOBBY, TEA_POINT[f.n], grid), `tea ${f.n}`).not.toBeNull();
    }
    expect(findPath(3, LOBBY, FOUNDER_SEAT)).not.toBeNull();
  });

  it("only enters rooms through doors (walls are respected)", () => {
    const grid = makeGrid(1);
    const school = ROOMS.find((r) => r.id === "f1_school")!;
    // corridor tile directly below a non-door wall tile
    const wallX = school.x;
    expect(grid.canStep(wallX, 10, wallX, 9)).toBe(false);
    expect(grid.canStep(school.door.x, 10, school.door.x, 9)).toBe(true);
  });

  it("does not place blocking furniture on doors or seats", () => {
    const blocked = new Set(OBJECTS.filter((o) => o.blocks).flatMap((o) => Array.from({ length: o.w * o.h }, (_, i) => `${o.floor}:${o.x + (i % o.w)},${o.y + Math.floor(i / o.w)}`)));
    for (const r of ROOMS) expect(blocked.has(`${r.floor}:${r.door.x},${r.door.y}`), r.id).toBe(false);
    for (const s of SEATS) expect(blocked.has(`${s.floor}:${s.x},${s.y}`), s.code).toBe(false);
  });
});

describe("office state (real vs visual)", () => {
  const base = { activation: "active", is_npc: false, work_shift: "morning", counts: {} as Record<string, number> };
  it("a real in-progress task shows Working even outside the visual shift (T08)", () => {
    expect(officeState({ ...base, counts: { in_progress: 1 } }, 23)).toEqual({ actual: "working", presence: "present" });
  });
  it("no tasks = standby; off shift hides the character", () => {
    expect(officeState(base, 10)).toEqual({ actual: "standby", presence: "present" });
    expect(officeState(base, 20)).toEqual({ actual: "standby", presence: "off_shift" });
  });
  it("registered or paused agents leave an empty desk", () => {
    expect(officeState({ ...base, activation: "registered" }, 10).presence).toBe("empty_desk");
    expect(officeState({ ...base, activation: "paused", counts: { in_progress: 2 } }, 10).presence).toBe("empty_desk");
  });
  it("waiting approval and failing automations come from records", () => {
    expect(officeState({ ...base, counts: { waiting_approval: 1 } }, 10).actual).toBe("waiting_approval");
    expect(officeState({ ...base, counts: { failing: 1, in_progress: 1 } }, 10).actual).toBe("error");
  });
  it("shift windows", () => {
    expect([onShift("morning", 8), onShift("morning", 16), onShift("evening", 23), onShift("night", 3), onShift("all_day", 3)]).toEqual([true, false, true, true, true]);
  });
});
