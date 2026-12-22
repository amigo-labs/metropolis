// The units' shadows on the arena (docs/specs/unit-shadows.md): what throws
// one, where they are drawn, and the switch. How dark they are is measured on
// real pixels in the smoke test (tools/determinism/src/smokeGraphics.ts).

import { afterEach, describe, expect, test } from "bun:test";
import * as THREE from "three";
import { createArenaUnits } from "../src/render/arenaUnits";
import { createGreyboxMeshes } from "../src/render/greybox";
import { loadShadowsPref, saveShadowsPref, shadowsAtBoot } from "../src/render/texVariants";
import { UnitShadows } from "../src/render/unitShadows";

const realStorage = (globalThis as { localStorage?: unknown }).localStorage;
function storage(initial: string | null) {
  let record = initial;
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: () => record,
    setItem: (_k: string, v: string) => {
      record = v;
    },
  };
  return () => record;
}
afterEach(() => {
  (globalThis as { localStorage?: unknown }).localStorage = realStorage;
});

function setUp(on: boolean) {
  const light = new THREE.DirectionalLight(0xffffff, 1);
  light.position.set(120, 180, 60);
  return { light, shadows: new UnitShadows(light, on) };
}

/** Whether (x, y, z) is inside the shadow camera's box. */
function covered(light: THREE.DirectionalLight, x: number, y: number, z: number): boolean {
  light.updateMatrixWorld();
  light.shadow.updateMatrices(light);
  const p = new THREE.Vector3(x, y, z)
    .applyMatrix4(light.shadow.camera.matrixWorldInverse)
    .applyMatrix4(light.shadow.camera.projectionMatrix);
  return Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && Math.abs(p.z) <= 1;
}

describe("unit shadows", () => {
  test("every unit's meshes throw one, projectiles and consoles do not (AC-01)", () => {
    const scene = new THREE.Scene();
    const g = createGreyboxMeshes(scene);
    const units = [
      g.avatarWalker,
      g.avatarHover,
      g.runner,
      g.guardian,
      g.juggernaut,
      g.fortress,
      g.warden,
      g.turretStandard,
      g.turretDefense,
    ];
    for (const b of g.all) expect(b.mesh.castShadow).toBe(units.includes(b));
    // The turrets' bases and the Dreadnought's guns are parts of units.
    const before = new Set(scene.children);
    createArenaUnits(scene, g);
    const parts = scene.children.filter((c) => !before.has(c));
    expect(parts.length).toBeGreaterThan(0);
    for (const p of parts) expect(p.castShadow).toBe(true);
  });

  test("the area holds 24 m around the view's ground point, wherever it looks (AC-03)", () => {
    const { light, shadows } = setUp(true);
    const camera = new THREE.PerspectiveCamera();
    const at = new THREE.Vector3();
    const dir = new THREE.Vector3();
    for (const [px, py, pz, tx, ty, tz] of [
      [100, 20, 90, 100, 2, 80], // a chase camera
      [40, 60, 40, 60, 2, 55], // from high up: 40 m along the axis at most
      [30, 3, 30, 31, 3, 30], // level
      [30, 3, 30, 31, 9, 34], // upward
      [128, 50, 128.01, 128, 0, 128], // straight down
    ]) {
      camera.position.set(px, py, pz);
      camera.lookAt(tx, ty, tz);
      camera.updateMatrixWorld();
      shadows.aim(camera, 2);
      camera.getWorldDirection(dir);
      const t = dir.y < 0 ? Math.min((2 - py) / dir.y, 40) : 40;
      at.copy(camera.position).addScaledVector(dir, t);
      for (let a = 0; a < 16; a++) {
        const x = at.x + Math.cos((a * Math.PI) / 8) * 24;
        const z = at.z + Math.sin((a * Math.PI) / 8) * 24;
        expect(covered(light, x, at.y, z)).toBe(true);
      }
    }
  });

  test("aiming turns nothing: the light keeps its direction, the map moves by whole texels (AC-08)", () => {
    const { light, shadows } = setUp(true);
    const want = new THREE.Vector3(120, 180, 60).normalize();
    const camera = new THREE.PerspectiveCamera();
    const step = new THREE.Vector3();
    const first = new THREE.Vector3();
    const texel =
      (light.shadow.camera.right - light.shadow.camera.left) / light.shadow.mapSize.width;
    const right = new THREE.Vector3(0, 1, 0).cross(want).normalize();
    const up = want.clone().cross(right);
    for (let i = 0; i < 40; i++) {
      camera.position.set(100 + i * 0.0137, 20, 90 - i * 0.0211);
      camera.lookAt(camera.position.x, 2, camera.position.z - 10);
      camera.updateMatrixWorld();
      shadows.aim(camera, 2);
      step.copy(light.position).sub(light.target.position).normalize();
      expect(step.distanceTo(want)).toBeLessThan(1e-6);
      if (i === 0) first.copy(light.target.position);
      step.copy(light.target.position).sub(first);
      for (const axis of [right, up]) {
        const n = step.dot(axis) / texel;
        expect(Math.abs(n - Math.round(n))).toBeLessThan(1e-3);
      }
    }
  });

  test("off: the light throws nothing and its map is freed (AC-07)", () => {
    const { light, shadows } = setUp(false);
    expect(light.castShadow).toBe(false);
    shadows.enabled = true;
    expect(light.castShadow).toBe(true);
    const map = new THREE.WebGLRenderTarget(4, 4);
    let freed = false;
    map.addEventListener("dispose", () => {
      freed = true;
    });
    light.shadow.map = map;
    shadows.enabled = false;
    expect(light.castShadow).toBe(false);
    expect(freed).toBe(true);
    expect(light.shadow.map).toBeNull();
  });
});

describe("the shadows preference", () => {
  test("on by default, a stored choice kept, the others left alone (AC-04)", () => {
    storage(null);
    expect(loadShadowsPref()).toBe(true);
    storage("not json");
    expect(loadShadowsPref()).toBe(true);
    const read = storage(JSON.stringify({ textures: "hd", bloom: false }));
    saveShadowsPref(false);
    expect(JSON.parse(read() ?? "{}")).toEqual({ textures: "hd", bloom: false, shadows: false });
    expect(loadShadowsPref()).toBe(false);
  });

  test("?shadows=on|off over the choice and the software renderer (AC-05)", () => {
    const q = (s: string) => new URLSearchParams(s);
    expect(shadowsAtBoot(q("shadows=on"), false, true)).toBe(true);
    expect(shadowsAtBoot(q("shadows=off"), true, false)).toBe(false);
    expect(shadowsAtBoot(q(""), true, true)).toBe(false);
  });
});
