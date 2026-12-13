import { describe, expect, test } from "bun:test";
import {
  ARCHETYPE,
  createEventBuffer,
  EV_DEATH,
  EV_EXPLOSION,
  EV_HIT,
  EV_SHOT,
  EV_TRANSFORM,
  PROJ_HEAVY,
  pushEvent,
  SHOT_SLOT_GUN,
} from "@metropolis/sim";
import * as THREE from "three";
import { type FxPoses, FxView, POSE_STRIDE } from "../src/render/fx/common";
import {
  FxEnhance,
  parseFxEnhance,
  parseTransformStyle,
  type TransformStyle,
} from "../src/render/fx/enhance";

function resolve(_t: number, _a: number, _b: number, _c: number, out: Float32Array): boolean {
  out[0] = 10;
  out[1] = 0;
  out[2] = 20;
  out[3] = 0;
  return true;
}

function one(type: number, a: number, b: number, c: number) {
  const ev = createEventBuffer();
  pushEvent(ev, type, a, b, c);
  return ev;
}

function emitted(type: number, a: number, b: number, c: number): number {
  const fx = new FxEnhance(new THREE.Scene(), true);
  fx.groundAt = () => 0;
  fx.pump(one(type, a, b, c), resolve);
  return fx.count;
}

describe("enhanced weapon effects (ADR-007)", () => {
  test("on unless ?fxplus=off", () => {
    expect(parseFxEnhance(new URLSearchParams(""))).toBe(true);
    expect(parseFxEnhance(new URLSearchParams("fxplus=on"))).toBe(true);
    expect(parseFxEnhance(new URLSearchParams("fxplus=off"))).toBe(false);
  });

  test("off draws nothing extra", () => {
    const fx = new FxEnhance(new THREE.Scene(), false);
    fx.pump(one(EV_DEATH, 2, 0, ARCHETYPE.RUNNER), resolve);
    expect(fx.count).toBe(0);
  });

  test("a shot, a hit, a rocket's blast and a death each emit; a death the most", () => {
    const shot = emitted(EV_SHOT, 1, SHOT_SLOT_GUN, 0);
    const hit = emitted(EV_HIT, 2, 0, 1);
    const blast = emitted(EV_EXPLOSION, 160, 320, PROJ_HEAVY);
    const death = emitted(EV_DEATH, 2, 0, ARCHETYPE.RUNNER);
    expect(shot).toBeGreaterThan(0);
    expect(hit).toBeGreaterThan(0);
    expect(blast).toBeGreaterThan(hit);
    expect(death).toBeGreaterThan(hit);
  });

  test("a dying round or console draws no explosion", () => {
    expect(emitted(EV_DEATH, 2, 0, ARCHETYPE.PROJECTILE)).toBe(0);
    expect(emitted(EV_DEATH, 2, 0, ARCHETYPE.CONSOLE)).toBe(0);
  });

  test("everything dies out on the sim's clock, and a paused sim keeps it", () => {
    const fx = new FxEnhance(new THREE.Scene(), true);
    fx.groundAt = () => 0;
    fx.pump(one(EV_DEATH, 2, 0, ARCHETYPE.RUNNER), resolve);
    const view = new FxView();
    const n = fx.count;
    fx.update(0, view);
    expect(fx.count).toBe(n);
    for (let i = 0; i < 100; i++) fx.update(1 / 15, view);
    expect(fx.count).toBe(0);
  });
});

/** A pose table with entity 3 drawn at (10, 0, 20). */
function posesWith(entity: number): FxPoses {
  const table = new Float32Array(64 * POSE_STRIDE);
  const live = new Uint8Array(64);
  table[entity * POSE_STRIDE] = 10;
  table[entity * POSE_STRIDE + 2] = 20;
  live[entity] = 1;
  return { table, live };
}

function transforming(style: TransformStyle, hover: boolean): FxEnhance {
  const fx = new FxEnhance(new THREE.Scene(), true);
  fx.groundAt = () => 0;
  fx.poses = posesWith(3);
  fx.transformStyle = style;
  fx.pump(one(EV_TRANSFORM, 3, hover ? 1 : 0, 41), resolve);
  return fx;
}

describe("enhanced transform", () => {
  test("?fxtransform names the look", () => {
    expect(parseTransformStyle(new URLSearchParams(""))).toBe("energy");
    expect(parseTransformStyle(new URLSearchParams("fxtransform=thrust"))).toBe("thrust");
    expect(parseTransformStyle(new URLSearchParams("fxtransform=shock"))).toBe("shock");
    expect(parseTransformStyle(new URLSearchParams("fxtransform=all"))).toBe("all");
    expect(parseTransformStyle(new URLSearchParams("fxtransform=off"))).toBe("off");
    expect(parseTransformStyle(new URLSearchParams("fxtransform=nonsense"))).toBe("energy");
  });

  test("every look draws through the change, both ways, and dies out after it", () => {
    const view = new FxView();
    for (const style of ["energy", "thrust", "shock", "all"] as const) {
      for (const hover of [true, false]) {
        const fx = transforming(style, hover);
        fx.update(1 / 30, view);
        const first = fx.count;
        for (let i = 0; i < 20; i++) fx.update(1 / 30, view);
        expect([style, hover, fx.count > first]).toEqual([style, hover, true]);
        for (let i = 0; i < 200; i++) fx.update(1 / 30, view);
        expect([style, hover, fx.count]).toEqual([style, hover, 0]);
      }
    }
  });

  test("off draws nothing, and neither does the layer switched off", () => {
    const view = new FxView();
    const off = transforming("off", true);
    for (let i = 0; i < 10; i++) off.update(1 / 30, view);
    expect(off.count).toBe(0);
    const disabled = new FxEnhance(new THREE.Scene(), false);
    disabled.poses = posesWith(3);
    disabled.pump(one(EV_TRANSFORM, 3, 1, 41), resolve);
    for (let i = 0; i < 10; i++) disabled.update(1 / 30, view);
    expect(disabled.count).toBe(0);
  });

  test("a paused sim holds the change, and a mech that is gone ends it", () => {
    const view = new FxView();
    const fx = transforming("energy", true);
    fx.update(1 / 30, view);
    const n = fx.count;
    for (let i = 0; i < 10; i++) fx.update(0, view);
    expect(fx.count).toBe(n);
    (fx.poses as FxPoses).live[3] = 0;
    for (let i = 0; i < 200; i++) fx.update(1 / 30, view);
    expect(fx.count).toBe(0);
  });
});
