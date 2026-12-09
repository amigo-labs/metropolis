// The trench bridges of proving-ground and bug-hunt (fcop-fidelity.md P17,
// SIM_VERSION 118). The dump marks a deck where a second floor stands over the
// ground, per point, and the sim reads the mark at a cell's low corner; where a
// bridge leaves flush ground, the cell between the bank and the first marked
// point was the ground's, which there slopes from the bank into the trench. A
// walker following the road slid down it under the bridge and stood in the
// trench for good. The original's walker stands on the bridge's plate from the
// bank on (`terrain_surface_at` 0x00453ef0); stage 1 (convert.ts
// coverBridgeheads) carries the deck onto every cell the original's plates
// cover.
//
// The same holds coming back. South of the second bridge the original's road
// is a one-cell ramp, 0.5 m at the bridge down to the ground two cells on, and
// its plate is that cell's only floor: the dump, which keeps the lowest floor
// at each point, has the neighbours' ground there, and gave the bridge's last
// cell a corner a metre up. A walker going north met a 0.66 m step, walked
// under the deck and dropped into the trench. Stage 1 now takes a deck's
// corner heights from the original's plates and follows the plate onto the
// ramp.

import { describe, expect, it } from "bun:test";
import { BUG_HUNT_ID, getMapById, PROVING_GROUND_ID, sampleHeight } from "../src/map";
import { resolveWalker } from "../src/units";

/** The road over the two bridges south of base 0, bank to bank. */
const ROAD: readonly (readonly [number, number])[] = [
  [114.5, 88],
  [114.5, 90.5625],
  [115.375, 94.875],
  [115.375, 101.5],
];

/** The walker's lowest height along a polyline, its height carried as the stepper carries it. */
function lowestOnWalk(mapId: string, line: readonly (readonly [number, number])[]): number {
  const map = getMapById(mapId);
  let h = resolveWalker(
    map,
    line[0][0],
    line[0][1],
    sampleHeight(map, line[0][0], line[0][1]),
  ).height;
  let lowest = h;
  for (let k = 1; k < line.length; k++) {
    const [ax, ay] = line[k - 1];
    const [bx, by] = line[k];
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay) * 8);
    for (let s = 1; s <= steps; s++) {
      const f = s / steps;
      h = resolveWalker(map, ax + (bx - ax) * f, ay + (by - ay) * f, h).height;
      if (h < lowest) lowest = h;
    }
  }
  return lowest;
}

describe("the trench bridges", () => {
  for (const id of [PROVING_GROUND_ID, BUG_HUNT_ID]) {
    it(`${id}: a walker crosses both bridges northwards too`, () => {
      const back = [[115.375, 103] as const, ...[...ROAD].reverse()];
      expect(lowestOnWalk(id, back)).toBeGreaterThanOrEqual(0);
      for (const dx of [0.25, 0.5]) {
        const line = back.map(([x, y]) => [x + dx, y] as const);
        expect(lowestOnWalk(id, line)).toBeGreaterThanOrEqual(0);
      }
    });

    it(`${id}: a walker on the road crosses both bridges without dropping into the trench`, () => {
      // The trench floor is 2 m down; the road and the bridges stand at 0 to 0.5 m.
      expect(lowestOnWalk(id, ROAD)).toBeGreaterThanOrEqual(0);
    });

    it(`${id}: the same walk further east on the road stays up too`, () => {
      // East only: the second bridge begins at x 115, and west of it the
      // original's own walker drops into the trench.
      for (const dx of [0.25, 0.5]) {
        const line = ROAD.map(([x, y]) => [x + dx, y] as const);
        expect(lowestOnWalk(id, line)).toBeGreaterThanOrEqual(0);
      }
    });
  }
});
