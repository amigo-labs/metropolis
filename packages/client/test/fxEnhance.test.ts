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
import { FxEnhance, parseFxEnhance } from "../src/render/fx/enhance";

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
