import { describe, expect, it } from "vitest";
import { ELEV, FLOORS, floorAtY, floorBase, floorTop, INTERIOR_W, meetingSeats, pantryOf, roomAt, ROOMS, SEATS, seatOf, slideIndex, slidePath } from "@/lib/hq/office/map";
import { officeState, onShift } from "@/lib/hq/office/state";

describe("cutaway tower map", () => {
  it("gives every AI employee (AI-001…AI-033) exactly one workstation", () => {
    const codes = SEATS.map((s) => s.code).sort();
    expect(codes).toEqual(Array.from({ length: 33 }, (_, i) => `AI-${String(i + 1).padStart(3, "0")}`));
  });

  it("rooms fill each floor wall-to-wall without overlapping the elevator", () => {
    for (const f of FLOORS) {
      const rooms = ROOMS.filter((r) => r.floor === f.n).sort((a, b) => a.x0 - b.x0);
      let x = 0;
      for (const r of rooms) {
        if (x === ELEV.x0) x = ELEV.x1;
        expect(r.x0, `${r.id} starts where the previous room ends`).toBe(x);
        expect(r.x1).toBeGreaterThan(r.x0);
        x = r.x1;
      }
      expect(x).toBe(INTERIOR_W);
    }
  });

  it("every floor has a pantry with a slide entrance", () => {
    for (const f of FLOORS) expect(pantryOf(f.n).kind).toBe("pantry");
  });

  it("seats sit inside their own room", () => {
    for (const s of SEATS) {
      expect(roomAt(s.floor, s.x)?.id, s.code).toBe(s.room);
      expect(s.x < ELEV.x0 || s.x > ELEV.x1).toBe(true);
    }
    expect(seatOf("AI-001")?.floor).toBe(3);
  });

  it("meeting rooms seat the largest department meeting (7+ people)", () => {
    for (const r of ROOMS.filter((r) => r.kind === "meeting")) expect(meetingSeats(r).length, r.id).toBeGreaterThanOrEqual(8);
  });

  it("floors stack top to bottom and can be found from a y position", () => {
    for (const f of FLOORS) {
      expect(floorBase(f.n)).toBeGreaterThan(floorTop(f.n));
      expect(floorAtY((floorTop(f.n) + floorBase(f.n)) / 2)).toBe(f.n);
    }
    expect(floorTop(3)).toBeLessThan(floorTop(0));
  });

  it("the slide only goes down and stops at every floor's entrance", () => {
    const p = slidePath();
    for (let i = 1; i < p.length; i++) expect(p[i].y).toBeGreaterThan(p[i - 1].y);
    for (const f of FLOORS) expect(Math.abs(p[slideIndex(f.n)].y - floorBase(f.n))).toBeLessThan(30);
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

describe("meetings in the office", () => {
  const base = { activation: "active", is_npc: false, work_shift: "morning", counts: {} as Record<string, number> };
  it("an agent in a live meeting shows In a meeting and is present", () => {
    expect(officeState({ ...base, counts: { in_meeting: 1 } }, 22)).toEqual({ actual: "in_meeting", presence: "present" });
  });
});
