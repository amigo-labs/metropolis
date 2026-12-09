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
//
// SIM_VERSION 119 switches the pass on for the other four arenas, and lets a
// cliff's rim join from the ground beside it: where a road's last cell ends in
// a drop, the dump's lowest floor at the shared points made that cell a slope
// into the drop, a metre before the original's edge.

import { describe, expect, it } from "bun:test";
import {
  BUG_HUNT_ID,
  getMapById,
  LA_CANTINA_ID,
  PROVING_GROUND_ID,
  sampleHeight,
  URBAN_JUNGLE_ID,
  VENICE_BEACH_ID,
} from "../src/map";
import { resolveWalker, surfaceBelow } from "../src/units";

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

describe("the other arenas' decks and rims", () => {
  /** The same walk there and back. */
  const bothWays = (id: string, line: readonly (readonly [number, number])[]): number =>
    Math.min(lowestOnWalk(id, line), lowestOnWalk(id, [...line].reverse()));

  it("venice-beach: the bridge at (143, 141-147) carries a walker both ways", () => {
    // Ramp foot to ramp foot at -2 m, the deck at -1 m between them. The dump
    // had the deck's cells a metre and more lower, and a 1 m step at each end.
    for (const x of [142.5, 143, 143.5]) {
      expect(
        bothWays(VENICE_BEACH_ID, [
          [x, 136],
          [x, 152],
        ]),
      ).toBeGreaterThanOrEqual(-2.01);
    }
  });

  it("urban-jungle: the road at (151, 76-82) no longer drops a walker 3 m", () => {
    expect(
      bothWays(URBAN_JUNGLE_ID, [
        [151.1, 82.2],
        [151.3, 76],
      ]),
    ).toBeGreaterThanOrEqual(-0.01);
  });

  it("la-cantina: the hub road's last metre before its edge is flat, as the original's plate", () => {
    // The road's plate runs to y 90 at 0 m and the ground beyond lies 2 m
    // down; the sim's ground sloped from y 89. Onto the last metre from the
    // road, along it, and back onto the road.
    expect(
      bothWays(LA_CANTINA_ID, [
        [102.6, 88.5],
        [102.6, 89.75],
        [106.2, 89.75],
        [106.2, 88.5],
      ]),
    ).toBeGreaterThanOrEqual(-0.01);
  });
});

// SIM_VERSION 120. The dump's mark is a point's, and the sim reads it at a
// cell's low corner: on a deck's far edges that left one cell of floor in the
// air past the original's last plate, and on its near edges a cell of the deck
// unmarked. Stage 1 now moves a mark with no plate under it onto the cell
// around the point that has one, and clears it where none has.
describe("a deck ends where the original's plate ends", () => {
  it("la-cantina: no floor hangs in the air past the hub road's edge", () => {
    // The road's plate ends at y 90; the original has the ground only, 2 m
    // down, in the cells (102-106, 90).
    const map = getMapById(LA_CANTINA_ID);
    for (const x of [102.5, 103.5, 104.5, 105.5]) {
      const under = surfaceBelow(map, x, 90.5, 0.2);
      expect(under.layer).toBe(0);
      expect(under.height).toBeLessThan(-1.9);
    }
  });

  it("urban-jungle: the slab at (95.5-97, 89-90) is a floor over its whole plate", () => {
    // One plate at 0 m, a cell deep, the ground falling 1.4 m around it; the
    // dump marked the points on its far side and not its own cell.
    const map = getMapById(URBAN_JUNGLE_ID);
    expect(surfaceBelow(map, 96.25, 89.875, 0.2).height).toBeCloseTo(0, 2);
    expect(surfaceBelow(map, 96.5, 90.5, 0.2).height).toBeLessThan(-1.3);
  });
});
