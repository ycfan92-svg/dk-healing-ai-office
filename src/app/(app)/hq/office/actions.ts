"use server";
import { assertCapability } from "@/lib/auth";
import { run, type ActionResult } from "@/lib/action";
import { loadOfficeSnapshot, type OfficeSnapshot } from "./snapshot";

/** Polled by the virtual office every ~20 s while the tab is visible (no websockets needed on the free plan). */
export async function getOfficeSnapshot(): Promise<ActionResult<OfficeSnapshot>> {
  return run(async () => {
    await assertCapability("hq.view");
    return loadOfficeSnapshot();
  });
}
