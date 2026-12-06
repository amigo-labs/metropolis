// render/fx/ribbons.ts: a type-88 strand's drift (`cact_effect_link_tick`
// 0x0043d644): each interior point moves by its lateral offset times the
// record's rate (+0x42) / 4096 / 128 an engine tick, the two ends never.

import { expect, test } from "bun:test";
import * as THREE from "three";
import { makeRaiseAt } from "../src/effects/chain";
import { FX_RECORDS } from "../src/effects/fcopEffects.generated";
import type { Fx88 } from "../src/effects/records";
import { Ribbons } from "../src/render/fx/ribbons";

interface LinkInternals {
  spx: Float32Array;
  spy: Float32Array;
  spz: Float32Array;
  tickLinks(dt: number, poses: null): void;
}

function laid(drift: number) {
  const shipped = FX_RECORDS.find((r) => r.type === 88 && r.strands === 10) as Fx88;
  expect(shipped.drift).toBe(-4096);
  const rec: Fx88 = { ...shipped, life: 10000, drift };
  const ribbons = new Ribbons(new THREE.Scene());
  const at = makeRaiseAt();
  at.y = 0.6;
  at.endX = 10;
  at.endY = 0.6;
  at.endZ = 0;
  expect(ribbons.link(rec, at)).toBe(true);
  const r = ribbons as unknown as LinkInternals;
  // Strand 9 is not laid again before engine tick 100.
  const o = 9 * 33;
  const n = rec.segments;
  const before = {
    x: r.spx.slice(o, o + n + 1),
    y: r.spy.slice(o, o + n + 1),
    z: r.spz.slice(o, o + n + 1),
  };
  return { r, o, n, before };
}

test("a shipped strand's jag is halfway back to its chord after 64 engine ticks", () => {
  const { r, o, n, before } = laid(-4096);
  for (let f = 0; f < 16; f++) r.tickLinks(4, null);
  let jag = 0;
  for (let k = 1; k < n; k++) {
    jag += Math.abs(before.y[k] - 0.6) + Math.abs(before.z[k]);
    expect(r.spx[o + k]).toBeCloseTo(before.x[k], 5);
    expect(r.spy[o + k] - 0.6).toBeCloseTo((before.y[k] - 0.6) / 2, 5);
    expect(r.spz[o + k]).toBeCloseTo(before.z[k] / 2, 5);
  }
  expect(jag).toBeGreaterThan(0);
  // The two ends stay put.
  expect(r.spx[o]).toBe(before.x[0]);
  expect(r.spx[o + n]).toBe(before.x[n]);
  expect(r.spy[o + n]).toBe(before.y[n]);
});

test("a record with rate 0 keeps its jag", () => {
  const { r, o, n, before } = laid(0);
  for (let f = 0; f < 16; f++) r.tickLinks(4, null);
  for (let k = 0; k <= n; k++) {
    expect(r.spy[o + k]).toBe(before.y[k]);
    expect(r.spz[o + k]).toBe(before.z[k]);
  }
});
