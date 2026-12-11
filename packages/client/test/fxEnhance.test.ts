import { describe, expect, test } from "bun:test";
import {
  ARCHETYPE,
  createEventBuffer,
  EV_DEATH,
  EV_EXPLOSION,
  EV_HIT,
  EV_SHOT,
  PROJ_HEAVY,
  pushEvent,
  SHOT_SLOT_GUN,
} from "@metropolis/sim";
import * as THREE from "three";
import { FxView } from "../src/render/fx/common";
import { FX_ENHANCE_OFF, FxEnhance, parseFxEnhance } from "../src/render/fx/enhance";

function resolve(_t: number, _a: number, _b: number, _c: number, out: Float32Array): boolean {
  out[0] = 10;
  out[1] = 0;
  out[2] = 20;
  out[3] = 0;
  return true;
}

function battle() {
  const ev = createEventBuffer();
  pushEvent(ev, EV_SHOT, 1, SHOT_SLOT_GUN, 0);
  pushEvent(ev, EV_HIT, 2, 0, 1);
  pushEvent(ev, EV_EXPLOSION, 160, 320, PROJ_HEAVY);
  pushEvent(ev, EV_DEATH, 2, 0, ARCHETYPE.RUNNER);
  return ev;
}

describe("enhanced weapon effects", () => {
  test("?fxm, ?fxi and ?fxe pick a variant 1..3, anything else none", () => {
    expect(parseFxEnhance(new URLSearchParams("fxm=1&fxi=3&fxe=2"))).toEqual({
      muzzle: 1,
      impact: 3,
      explosion: 2,
    });
    expect(parseFxEnhance(new URLSearchParams("fxm=4&fxi=x"))).toEqual(FX_ENHANCE_OFF);
  });

  test("off draws nothing extra", () => {
    const fx = new FxEnhance(new THREE.Scene(), FX_ENHANCE_OFF);
    fx.pump(battle(), resolve);
    expect(fx.count).toBe(0);
  });

  for (let v = 1; v <= 3; v++) {
    test(`variant ${v} of every group emits, then dies out on the sim's clock`, () => {
      const fx = new FxEnhance(new THREE.Scene(), { muzzle: v, impact: v, explosion: v });
      fx.groundAt = () => 0;
      fx.pump(battle(), resolve);
      expect(fx.count).toBeGreaterThan(0);
      const view = new FxView();
      // A paused sim (no time) keeps everything.
      const n = fx.count;
      fx.update(0, view);
      expect(fx.count).toBe(n);
      for (let i = 0; i < 100; i++) fx.update(1 / 15, view);
      expect(fx.count).toBe(0);
    });
  }

  test("each group alone emits only for its own events", () => {
    const ev = createEventBuffer();
    pushEvent(ev, EV_SHOT, 1, SHOT_SLOT_GUN, 0);
    const explosionOnly = new FxEnhance(new THREE.Scene(), { muzzle: 0, impact: 0, explosion: 2 });
    explosionOnly.pump(ev, resolve);
    expect(explosionOnly.count).toBe(0);
    const muzzleOnly = new FxEnhance(new THREE.Scene(), { muzzle: 2, impact: 0, explosion: 0 });
    muzzleOnly.pump(ev, resolve);
    expect(muzzleOnly.count).toBeGreaterThan(0);
  });
});
