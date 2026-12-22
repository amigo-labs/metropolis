// The light the enhanced effects throw (docs/specs/effect-light.md): when a
// flash starts, how it fades, which six are kept, and what reads it. How bright
// it lands on a wall is the smoke test's (tools/determinism/src/smokeGraphics.ts).

import { beforeEach, describe, expect, test } from "bun:test";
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
  SHOT_SLOT_HEAVY,
} from "@metropolis/sim";
import * as THREE from "three";
import { type FcopModel, faceMaterials, facePassOf, materialList } from "../src/render/fcopModel";
import { FxView } from "../src/render/fx/common";
import { FxEnhance } from "../src/render/fx/enhance";
import { FLASH_MAX, FlashLights, flashLit, flashUniforms } from "../src/render/fx/lights";

const view = new FxView();
const count = (): number => flashUniforms.fxFlashCount.value;
/** Flash `i` as the shader reads it: [x, y, z, reach] and [r, g, b]. */
const at = (i: number): number[] => [...flashUniforms.fxFlashAt.value.subarray(i * 4, i * 4 + 4)];
const colour = (i: number): number[] => [
  ...flashUniforms.fxFlashColour.value.subarray(i * 3, i * 3 + 3),
];
const reaches = (): number[] =>
  Array.from({ length: count() }, (_, i) => at(i)[3]).sort((a, b) => a - b);

function resolve(_t: number, _a: number, _b: number, _c: number, out: Float32Array): boolean {
  out.set([10, 0, 20, 0]);
  return true;
}
function effects(on = true): FxEnhance {
  const fx = new FxEnhance(new THREE.Scene(), on);
  fx.groundAt = () => 0;
  return fx;
}
function raise(fx: FxEnhance, type: number, a: number, b: number, c: number): void {
  const ev = createEventBuffer();
  pushEvent(ev, type, a, b, c);
  fx.pump(ev, resolve);
}

beforeEach(() => new FlashLights().clear());

describe("a flash", () => {
  test("starts with a muzzle flash and an explosion, at its place, the explosion's reaching further (AC-01)", () => {
    const shot = effects();
    raise(shot, EV_SHOT, 1, SHOT_SLOT_HEAVY, 0);
    shot.update(0, view);
    expect(count()).toBe(1);
    const muzzle = at(0);
    expect(Math.hypot(muzzle[0] - 10, muzzle[2] - 20)).toBeLessThan(2);

    const blast = effects();
    raise(blast, EV_EXPLOSION, 160, 320, PROJ_HEAVY);
    blast.update(0, view);
    expect(count()).toBe(1);
    expect([at(0)[0], at(0)[2]]).toEqual([10, 20]);
    expect(at(0)[1]).toBeGreaterThan(0);
    expect(at(0)[3]).toBeGreaterThan(muzzle[3]);

    const death = effects();
    raise(death, EV_DEATH, 2, 0, ARCHETYPE.RUNNER);
    death.update(0, view);
    expect(count()).toBe(1);
  });

  test("does not start with an impact or a change of form", () => {
    const fx = effects();
    raise(fx, EV_HIT, 2, 0, 1);
    raise(fx, EV_TRANSFORM, 3, 1, 41);
    fx.update(0, view);
    expect(count()).toBe(0);
  });

  test("fades and is out within 0.15 s for a muzzle flash, 0.6 s for an explosion (AC-03)", () => {
    for (const [type, a, b, c, most] of [
      [EV_SHOT, 1, SHOT_SLOT_GUN, 0, 0.15],
      [EV_EXPLOSION, 160, 320, PROJ_HEAVY, 0.6],
    ] as const) {
      const fx = effects();
      raise(fx, type, a, b, c);
      fx.update(0, view);
      const fresh = colour(0)[0];
      for (let i = 0; i < 5; i++) fx.update(most / 15, view);
      expect(count()).toBe(1);
      expect(colour(0)[0]).toBeLessThan(fresh);
      for (let i = 0; i < 10; i++) fx.update(most / 15, view);
      expect(count()).toBe(0);
    }
  });

  test("neither fades nor ends while the sim is paused (AC-06)", () => {
    const fx = effects();
    raise(fx, EV_EXPLOSION, 160, 320, PROJ_HEAVY);
    fx.update(0.1, view);
    const before = [...at(0), ...colour(0)];
    for (let i = 0; i < 100; i++) fx.update(0, view);
    expect(count()).toBe(1);
    expect([...at(0), ...colour(0)]).toEqual(before);
  });

  test("is not lit with the effects off, and goes out when they are switched off (AC-05)", () => {
    const off = effects(false);
    raise(off, EV_EXPLOSION, 160, 320, PROJ_HEAVY);
    off.update(0, view);
    expect(count()).toBe(0);
    const fx = effects();
    raise(fx, EV_EXPLOSION, 160, 320, PROJ_HEAVY);
    fx.update(0, view);
    expect(count()).toBe(1);
    fx.enabled = false;
    expect(count()).toBe(0);
  });

  test("goes out with the match (AC-07)", () => {
    const fx = effects();
    raise(fx, EV_EXPLOSION, 160, 320, PROJ_HEAVY);
    fx.update(0, view);
    fx.reset();
    expect(count()).toBe(0);
    fx.update(0.01, view);
    expect(count()).toBe(0);
  });
});

describe("the six lit at once (AC-04)", () => {
  const start = (l: FlashLights, reach: number, brightness = 1, life = 1): void =>
    l.start(0, 0, 0, reach, brightness, life);

  test("a stronger one takes the weakest one's place, a weaker one is left out", () => {
    const l = new FlashLights();
    for (const reach of [5, 3, 8, 6, 7, 4]) start(l, reach);
    l.update(0);
    expect(count()).toBe(FLASH_MAX);
    start(l, 2);
    l.update(0);
    expect(reaches()).toEqual([3, 4, 5, 6, 7, 8]);
    start(l, 3.5);
    l.update(0);
    expect(reaches()).toEqual([3.5, 4, 5, 6, 7, 8]);
  });

  test("strength is the brightness at that moment, not the one it began with", () => {
    const l = new FlashLights();
    start(l, 10, 1, 1);
    for (let i = 0; i < 5; i++) start(l, 4, 1, 100);
    l.update(0.9); // the first has faded below the others
    start(l, 5);
    l.update(0);
    expect(reaches()).toEqual([4, 4, 4, 4, 4, 5]);
  });
});

test("starting, fading and handing over keep the same arrays (AC-08)", () => {
  const { fxFlashAt, fxFlashColour } = flashUniforms;
  const [a, b] = [fxFlashAt.value, fxFlashColour.value];
  const l = new FlashLights();
  const held = Object.values(l);
  for (let i = 0; i < 50; i++) {
    l.start(i, 0, 0, 5, 1, 0.3);
    l.update(0.05);
  }
  expect(fxFlashAt.value).toBe(a);
  expect(fxFlashColour.value).toBe(b);
  for (const [i, v] of Object.values(l).entries()) {
    if (typeof v === "object") expect(v).toBe(held[i]);
  }
});

describe("the surfaces that read it (AC-02)", () => {
  /** A material's shaders after its patches, over three's own source. */
  function patched(material: THREE.Material) {
    const lib = (material as THREE.MeshStandardMaterial).isMeshStandardMaterial
      ? THREE.ShaderLib.standard
      : THREE.ShaderLib.basic;
    const shader = {
      vertexShader: lib.vertexShader,
      fragmentShader: lib.fragmentShader,
      uniforms: {} as Record<string, unknown>,
    };
    material.onBeforeCompile(shader as never, {} as never);
    return shader;
  }
  function expectLit(material: THREE.Material): void {
    const s = patched(material);
    expect(s.uniforms.fxFlashCount).toBe(flashUniforms.fxFlashCount);
    expect(s.uniforms.fxFlashAt).toBe(flashUniforms.fxFlashAt);
    expect(s.uniforms.fxFlashColour).toBe(flashUniforms.fxFlashColour);
    expect(s.vertexShader).toContain("vFxWorld =");
    expect(s.fragmentShader).toContain("outgoingLight +=");
  }

  test("the arena's material", () => {
    const m = new THREE.MeshStandardMaterial();
    flashLit(m);
    expectLit(m);
  });

  test("a model's opaque faces, not the ones that are light, nor the weapons'", () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3));
    const model = {
      geometry,
      map: null,
      groups: [
        { mode: "opaque", tint: null, map: null, start: 0, count: 3 },
        { mode: "half", tint: null, map: null, start: 0, count: 3 },
        { mode: "add", tint: null, map: null, start: 0, count: 3 },
      ],
      extras: undefined,
    } as unknown as FcopModel;
    for (const m of materialList(faceMaterials(model))) {
      if (facePassOf(m) !== "add") expectLit(m);
      else expect(patched(m).uniforms.fxFlashCount).toBeUndefined();
    }
    for (const m of materialList(faceMaterials(model, { unlit: true }))) {
      expect(patched(m).uniforms.fxFlashCount).toBeUndefined();
    }
  });
});
