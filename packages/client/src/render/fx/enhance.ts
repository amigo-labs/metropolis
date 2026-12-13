// Enhanced weapon effects: a layer drawn on top of the original's effect
// records (render/fx.ts), for muzzle flashes, impacts and explosions
// (ADR-007, the owner's choice of 2026-12-12 among three variants each).
//
// The original's records stay exactly as they are; this layer adds modern
// particles around them from the same sim events the sound cues read:
//
//   muzzle     a big flash that lights the ground, a tongue of fire, sparks,
//              lingering smoke
//   impact     a flash, puffs of dust, a few sparks
//   explosion  a flash and a glow on the ground, a ring, a cluster of fire with
//              two late bursts, sparks, rising embers, a thick column of smoke
//   transform  the X1-Alpha's change of form, followed for its 41 ticks: three
//              candidate looks (`?fxtransform=energy|thrust|shock|all|off`), the
//              owner's choice still open (ADR-007's addendum)
//
// On by default: the Preferences dialog's switch (render/texVariants.ts
// loadFxPlusPref) turns it off and on live; ?fxplus=off|on decides the boot
// state over the stored choice.
//
// One pool of camera-facing quads, two draws (alpha-blended smoke under the
// additive fire and light). The shapes are procedural in the fragment shader,
// no texture. Everything runs on the sim's clock, so a paused sim freezes it.
// Fixed-size typed arrays, filled in place: nothing allocates once a match runs
// (AGENTS.md renderer rule 1).

import {
  ARCHETYPE,
  ARCHETYPE_RADIUS,
  EV_DEATH,
  EV_EXPLOSION,
  EV_HIT,
  EV_ROUND_IMPACT,
  EV_SHOT,
  EV_TRANSFORM,
  EVENT_STRIDE,
  type EventBuffer,
  MUZZLE_HEIGHT,
  MUZZLE_OFFSET,
  PROJ_GRENADE,
  PROJ_HEAVY,
  PROJ_HYPER,
  PROJ_MINE,
  PROJ_MORTAR,
  PROJ_PLASMA,
  PROJ_ROUND,
  PROJ_TORPEDO,
  SHOT_SLOT_GUN,
  SHOT_SLOT_HEAVY,
  SHOT_SLOT_SPECIAL,
  TICK_HZ,
} from "@metropolis/sim";
import * as THREE from "three";
import { FX_OUTPUT, type FxPoses, type FxView, POSE_STRIDE, prepareMesh } from "./common";

/** Where an event happened: render/fx.ts's FxPoseResolver. */
export type EnhanceResolver = (
  type: number,
  a: number,
  b: number,
  c: number,
  out: Float32Array,
) => boolean;

/**
 * Whether the layer is drawn at boot: ?fxplus=off or on, else the stored
 * preference `pref`.
 */
export function parseFxEnhance(params: URLSearchParams, pref = true): boolean {
  const raw = params.get("fxplus");
  return raw === "off" ? false : raw === "on" ? true : pref;
}

/** The transform's look: three candidates for the owner's choice, or none. */
export type TransformStyle = "off" | "energy" | "thrust" | "shock" | "all";

/**
 * `?fxtransform=energy|thrust|shock|all|off` (`all` draws the three at once);
 * the default while the choice is open: energy.
 */
export function parseTransformStyle(params: URLSearchParams): TransformStyle {
  const raw = params.get("fxtransform");
  return raw === "off" || raw === "thrust" || raw === "shock" || raw === "all" ? raw : "energy";
}

/** Transforms in flight at most: one a mech, and a match has two. */
const MORPH_MAX = 4;

// --- shapes -------------------------------------------------------------------

/** A soft round glow. */
const SH_GLOW = 0;
/** A billow of smoke (alpha layer). */
const SH_SMOKE = 1;
/** A streak stretched along its velocity on screen. */
const SH_STREAK = 2;
/** A flat ring on the ground, expanding. */
const SH_RING = 3;
/** A flat glow on the ground. */
const SH_GROUND = 4;
/** A glow with four spikes. */
const SH_STAR = 5;
/** A turbulent ball of fire. */
const SH_FIRE = 6;

const LAYER_ADD = 0;
const LAYER_ALPHA = 1;

/** Live particles at most, per layer. */
export const ENHANCE_MAX = 3000;

const VERTEX = /* glsl */ `
attribute vec4 iPos;    // xyz, size
attribute vec4 iColour; // rgb (display values), alpha
attribute vec4 iVel;    // velocity xyz, stretch
attribute vec4 iParam;  // shape, rotation, seed, progress
varying vec2 vUv;
varying vec4 vColour;
varying vec4 vParam;
void main() {
  vUv = position.xy;
  vColour = iColour;
  vParam = iParam;
  float shape = iParam.x;
  float size = iPos.w;
  if (shape > 2.5 && shape < 4.5) {
    // Flat on the ground.
    vec3 w = iPos.xyz + vec3(position.x * size, 0.03, position.y * size);
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
    return;
  }
  vec4 mv = viewMatrix * vec4(iPos.xyz, 1.0);
  vec2 c = position.xy;
  if (shape > 1.5 && shape < 2.5) {
    vec3 vv = mat3(viewMatrix) * iVel.xyz;
    vec2 d = vv.xy;
    float l = length(d);
    d = l > 1e-4 ? d / l : vec2(0.0, 1.0);
    vec2 n = vec2(-d.y, d.x);
    float len = size * (1.0 + iVel.w * l);
    mv.xy += d * (c.y * len) + n * (c.x * size * 0.35);
  } else {
    float s = sin(iParam.y);
    float k = cos(iParam.y);
    mv.xy += vec2(k * c.x - s * c.y, s * c.x + k * c.y) * size;
  }
  gl_Position = projectionMatrix * mv;
}`;

const FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec4 vColour;
varying vec4 vParam;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  return noise(p) * 0.55 + noise(p * 2.1 + 3.7) * 0.3 + noise(p * 4.3 + 7.1) * 0.15;
}
void main() {
  float shape = vParam.x;
  float seed = vParam.z;
  float prog = vParam.w;
  vec2 p = vUv * 2.0; // -1..1
  float r = length(p);
  float a = 0.0;
  vec3 col = vColour.rgb;
  if (shape < 0.5) {
    a = pow(max(0.0, 1.0 - r), 2.2);
    col = mix(col, vec3(1.0), pow(max(0.0, 1.0 - r * 1.8), 3.0) * 0.6);
  } else if (shape < 1.5) {
    float n = fbm(p * 1.6 + seed * 17.0 + vec2(0.0, -prog * 1.5));
    float edge = 1.0 - smoothstep(0.35, 1.0, r + (n - 0.5) * 0.7);
    a = edge * (0.55 + 0.45 * n);
    col *= 0.75 + 0.5 * n;
  } else if (shape < 2.5) {
    float across = 1.0 - abs(p.x);
    float along = 1.0 - abs(p.y);
    a = pow(max(0.0, across), 2.0) * pow(max(0.0, along), 0.6);
    col = mix(col, vec3(1.0), pow(max(0.0, across), 6.0) * 0.5);
  } else if (shape < 3.5) {
    float band = 1.0 - smoothstep(0.0, 0.16, abs(r - 0.86));
    a = band * (0.7 + 0.3 * noise(p * 6.0 + seed * 9.0));
  } else if (shape < 4.5) {
    a = pow(max(0.0, 1.0 - r), 1.6);
  } else if (shape < 5.5) {
    float g = pow(max(0.0, 1.0 - r), 2.5);
    float sx = pow(max(0.0, 1.0 - abs(p.y) * 14.0), 2.0) * max(0.0, 1.0 - abs(p.x));
    float sy = pow(max(0.0, 1.0 - abs(p.x) * 14.0), 2.0) * max(0.0, 1.0 - abs(p.y));
    a = max(g, max(sx, sy));
    col = mix(col, vec3(1.0), pow(max(0.0, 1.0 - r * 2.2), 2.0));
  } else {
    float n = fbm(p * 2.2 + seed * 13.0 + vec2(prog * 0.8, -prog * 2.0));
    float d = r + (n - 0.5) * 0.85;
    a = 1.0 - smoothstep(0.25, 0.95, d);
    float heat = clamp(1.0 - d * 0.9 + n * 0.3 - prog * 0.6, 0.0, 1.0);
    col = mix(col * 0.55, mix(col, vec3(1.0, 0.95, 0.75), heat * heat), heat);
  }
  if (a <= 0.002) discard;
  gl_FragColor = vec4(col, a * vColour.a);
  ${FX_OUTPUT}
}`;

interface Layer {
  readonly mesh: THREE.Mesh;
  readonly geometry: THREE.InstancedBufferGeometry;
  readonly pos: THREE.InstancedBufferAttribute;
  readonly colour: THREE.InstancedBufferAttribute;
  readonly vel: THREE.InstancedBufferAttribute;
  readonly param: THREE.InstancedBufferAttribute;
  /** The four, for the upload loop. */
  readonly all: readonly THREE.InstancedBufferAttribute[];
}

function makeLayer(
  scene: THREE.Scene,
  cap: number,
  blending: THREE.Blending,
  order: number,
): Layer {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute(
    "position",
    new THREE.BufferAttribute(
      new Float32Array([-0.5, 0.5, 0, 0.5, 0.5, 0, 0.5, -0.5, 0, -0.5, -0.5, 0]),
      3,
    ),
  );
  g.setIndex([0, 3, 1, 1, 3, 2]);
  const attr = (): THREE.InstancedBufferAttribute => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    a.setUsage(THREE.DynamicDrawUsage);
    return a;
  };
  const pos = attr();
  const colour = attr();
  const vel = attr();
  const param = attr();
  g.setAttribute("iPos", pos);
  g.setAttribute("iColour", colour);
  g.setAttribute("iVel", vel);
  g.setAttribute("iParam", param);
  g.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending,
    side: THREE.DoubleSide,
  });
  const mesh = prepareMesh(new THREE.Mesh(g, material), scene);
  mesh.renderOrder = order;
  return { mesh, geometry: g, pos, colour, vel, param, all: [pos, colour, vel, param] };
}

/** One emission's settings, filled in place before `emit` (module scratch). */
interface Emit {
  shape: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  delay: number;
  size0: number;
  size1: number;
  /** Colour at birth and at death, display values 0..1. */
  r0: number;
  g0: number;
  b0: number;
  r1: number;
  g1: number;
  b1: number;
  alpha: number;
  /** Fraction of the velocity lost per second. */
  drag: number;
  /** Metres per second squared, downward. */
  gravity: number;
  /** Streak length per metre a second of speed. */
  stretch: number;
  spin: number;
  /** Bounce off the ground (sparks). */
  bounce: number;
  /** How fast the alpha falls: 1 linear, 2 late, 0.5 early. */
  fade: number;
}

function blankEmit(): Emit {
  return {
    shape: 0,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0.2,
    delay: 0,
    size0: 1,
    size1: 1,
    r0: 1,
    g0: 1,
    b0: 1,
    r1: 1,
    g1: 1,
    b1: 1,
    alpha: 1,
    drag: 0,
    gravity: 0,
    stretch: 0,
    spin: 0,
    bounce: 0,
    fade: 1,
  };
}

const E = blankEmit();
const pose = new Float32Array(5);

/** Fields per particle in the state arrays. */
const F_X = 0;
const F_Y = 1;
const F_Z = 2;
const F_VX = 3;
const F_VY = 4;
const F_VZ = 5;
const F_AGE = 6;
const F_LIFE = 7;
const F_S0 = 8;
const F_S1 = 9;
const F_R0 = 10;
const F_G0 = 11;
const F_B0 = 12;
const F_R1 = 13;
const F_G1 = 14;
const F_B1 = 15;
const F_ALPHA = 16;
const F_DRAG = 17;
const F_GRAV = 18;
const F_STRETCH = 19;
const F_SPIN = 20;
const F_ROT = 21;
const F_SEED = 22;
const F_SHAPE = 23;
const F_BOUNCE = 24;
const F_FADE = 25;
const STRIDE = 26;

class Pool {
  readonly s: Float32Array;
  count = 0;
  constructor(
    readonly cap: number,
    readonly layer: Layer,
  ) {
    this.s = new Float32Array(cap * STRIDE);
  }

  add(e: Emit): void {
    if (this.count >= this.cap) return;
    const o = this.count++ * STRIDE;
    const s = this.s;
    s[o + F_X] = e.x;
    s[o + F_Y] = e.y;
    s[o + F_Z] = e.z;
    s[o + F_VX] = e.vx;
    s[o + F_VY] = e.vy;
    s[o + F_VZ] = e.vz;
    s[o + F_AGE] = -e.delay;
    s[o + F_LIFE] = e.life;
    s[o + F_S0] = e.size0;
    s[o + F_S1] = e.size1;
    s[o + F_R0] = e.r0;
    s[o + F_G0] = e.g0;
    s[o + F_B0] = e.b0;
    s[o + F_R1] = e.r1;
    s[o + F_G1] = e.g1;
    s[o + F_B1] = e.b1;
    s[o + F_ALPHA] = e.alpha;
    s[o + F_DRAG] = e.drag;
    s[o + F_GRAV] = e.gravity;
    s[o + F_STRETCH] = e.stretch;
    s[o + F_SPIN] = e.spin;
    s[o + F_ROT] = Math.random() * Math.PI * 2;
    s[o + F_SEED] = Math.random();
    s[o + F_SHAPE] = e.shape;
    s[o + F_BOUNCE] = e.bounce;
    s[o + F_FADE] = e.fade;
  }

  update(dt: number, ground: ((x: number, z: number) => number) | null): void {
    const s = this.s;
    let i = 0;
    while (i < this.count) {
      const o = i * STRIDE;
      const age = s[o + F_AGE] + dt;
      if (age >= s[o + F_LIFE]) {
        // Swap the last one in.
        this.count--;
        if (i !== this.count) s.copyWithin(o, this.count * STRIDE, this.count * STRIDE + STRIDE);
        continue;
      }
      s[o + F_AGE] = age;
      if (age > 0) {
        const k = Math.max(0, 1 - s[o + F_DRAG] * dt);
        s[o + F_VX] *= k;
        s[o + F_VY] = s[o + F_VY] * k - s[o + F_GRAV] * dt;
        s[o + F_VZ] *= k;
        s[o + F_X] += s[o + F_VX] * dt;
        s[o + F_Y] += s[o + F_VY] * dt;
        s[o + F_Z] += s[o + F_VZ] * dt;
        s[o + F_ROT] += s[o + F_SPIN] * dt;
        if (ground && s[o + F_BOUNCE] > 0) {
          const g = ground(s[o + F_X], s[o + F_Z]) + 0.03;
          if (s[o + F_Y] < g) {
            s[o + F_Y] = g;
            if (s[o + F_VY] < 0) s[o + F_VY] = -s[o + F_VY] * s[o + F_BOUNCE];
            s[o + F_VX] *= 0.6;
            s[o + F_VZ] *= 0.6;
          }
        }
      }
      i++;
    }
  }

  /** Writes the live, started particles into the layer's buffers. */
  write(): void {
    const s = this.s;
    const L = this.layer;
    const P = L.pos.array as Float32Array;
    const C = L.colour.array as Float32Array;
    const V = L.vel.array as Float32Array;
    const Q = L.param.array as Float32Array;
    let n = 0;
    for (let i = 0; i < this.count; i++) {
      const o = i * STRIDE;
      const age = s[o + F_AGE];
      if (age < 0) continue;
      const t = age / s[o + F_LIFE];
      const grow = 1 - (1 - t) * (1 - t);
      const w = n * 4;
      P[w] = s[o + F_X];
      P[w + 1] = s[o + F_Y];
      P[w + 2] = s[o + F_Z];
      P[w + 3] = s[o + F_S0] + (s[o + F_S1] - s[o + F_S0]) * grow;
      C[w] = s[o + F_R0] + (s[o + F_R1] - s[o + F_R0]) * t;
      C[w + 1] = s[o + F_G0] + (s[o + F_G1] - s[o + F_G0]) * t;
      C[w + 2] = s[o + F_B0] + (s[o + F_B1] - s[o + F_B0]) * t;
      // A quick fade-in over the first 8 %, then down by the fade curve.
      const fin = t < 0.08 ? t / 0.08 : 1;
      const f = s[o + F_FADE];
      const left = 1 - t;
      const out = f === 1 ? left : f === 2 ? 1 - t * t : f === 0.5 ? left * left : left;
      C[w + 3] = s[o + F_ALPHA] * fin * out;
      V[w] = s[o + F_VX];
      V[w + 1] = s[o + F_VY];
      V[w + 2] = s[o + F_VZ];
      V[w + 3] = s[o + F_STRETCH];
      Q[w] = s[o + F_SHAPE];
      Q[w + 1] = s[o + F_ROT];
      Q[w + 2] = s[o + F_SEED];
      Q[w + 3] = t;
      n++;
    }
    L.geometry.instanceCount = n;
    L.mesh.visible = n > 0;
    if (n > 0) {
      for (let k = 0; k < L.all.length; k++) {
        const a = L.all[k];
        a.clearUpdateRanges();
        a.addUpdateRange(0, n * 4);
        a.needsUpdate = true;
      }
    }
  }
}

// --- the palette (display values) ----------------------------------------------

function colour0(r: number, g: number, b: number): void {
  E.r0 = r;
  E.g0 = g;
  E.b0 = b;
}
function colour1(r: number, g: number, b: number): void {
  E.r1 = r;
  E.g1 = g;
  E.b1 = b;
}
function rand(lo: number, hi: number): number {
  return lo + Math.random() * (hi - lo);
}
/**
 * How many emissions at `rate` a second fall due between `t0` and `t1`; with
 * `first`, one more for the instant the span opens.
 */
function due(t0: number, t1: number, rate: number, first: boolean): number {
  return Math.floor(t1 * rate) - Math.floor(t0 * rate) + (first ? 1 : 0);
}

function reset(shape: number, x: number, y: number, z: number): void {
  E.shape = shape;
  E.x = x;
  E.y = y;
  E.z = z;
  E.vx = 0;
  E.vy = 0;
  E.vz = 0;
  E.delay = 0;
  E.drag = 0;
  E.gravity = 0;
  E.stretch = 0;
  E.spin = 0;
  E.bounce = 0;
  E.fade = 1;
  E.alpha = 1;
}

/** Fills E's velocity with a random direction about (dx, dy, dz) within `spread` (0..1), at `speed`. */
function aimVel(dx: number, dy: number, dz: number, spread: number, speed: number): void {
  let x = dx + (Math.random() * 2 - 1) * spread;
  let y = dy + (Math.random() * 2 - 1) * spread;
  let z = dz + (Math.random() * 2 - 1) * spread;
  const l = Math.sqrt(x * x + y * y + z * z) || 1;
  x /= l;
  y /= l;
  z /= l;
  E.vx = x * speed;
  E.vy = y * speed;
  E.vz = z * speed;
}

export class FxEnhance {
  private readonly add: Pool;
  private readonly alpha: Pool;
  private on: boolean;
  groundAt: ((x: number, z: number) => number) | null = null;
  /** A shot counter, to thin out a rapid gun's smoke. */
  private shots = 0;
  /** The entities' drawn poses: a transform's effects ride its mech. */
  poses: FxPoses | null = null;
  transformStyle: TransformStyle = "energy";
  /** Transforms in flight: the mech, the form it takes, seconds in, seconds in all. */
  private readonly morphEntity = new Int32Array(MORPH_MAX).fill(-1);
  private readonly morphHover = new Uint8Array(MORPH_MAX);
  private readonly morphAge = new Float32Array(MORPH_MAX);
  private readonly morphSpan = new Float32Array(MORPH_MAX);

  constructor(scene: THREE.Scene, enabled: boolean, cap = ENHANCE_MAX) {
    this.on = enabled;
    this.alpha = new Pool(cap, makeLayer(scene, cap, THREE.NormalBlending, 11));
    this.add = new Pool(cap, makeLayer(scene, cap, THREE.AdditiveBlending, 12));
  }

  get count(): number {
    return this.add.count + this.alpha.count;
  }

  private ground(x: number, z: number, fallback: number): number {
    return this.groundAt ? this.groundAt(x, z) : fallback;
  }

  private emit(layer: number): void {
    (layer === LAYER_ALPHA ? this.alpha : this.add).add(E);
  }

  /** This tick's events: shots, hits, round impacts, blasts and deaths. */
  pump(events: EventBuffer, resolve: EnhanceResolver): void {
    if (!this.on) return;
    const d = events.data;
    for (let i = 0; i < events.count; i++) {
      const o = i * EVENT_STRIDE;
      const type = d[o];
      const a = d[o + 1];
      const b = d[o + 2];
      const c = d[o + 3];
      if (type === EV_SHOT) {
        if (!resolve(EV_SHOT, a, b, c, pose)) continue;
        const yaw = pose[3];
        const fx = Math.cos(yaw);
        const fz = Math.sin(yaw);
        const x = pose[0] + fx * MUZZLE_OFFSET;
        const y = pose[1] + MUZZLE_HEIGHT;
        const z = pose[2] + fz * MUZZLE_OFFSET;
        // The gun fires every tick: smaller. Heavy and special: full.
        const size =
          b === SHOT_SLOT_GUN ? 0.6 : b === SHOT_SLOT_HEAVY || b === SHOT_SLOT_SPECIAL ? 1.1 : 0.85;
        this.muzzle(x, y, z, fx, fz, size);
      } else if (type === EV_HIT) {
        if (!resolve(EV_HIT, a, b, c, pose)) continue;
        this.impact(
          pose[0] + rand(-0.25, 0.25),
          pose[1] + rand(0.4, 1.0),
          pose[2] + rand(-0.25, 0.25),
          0.8,
        );
      } else if (type === EV_ROUND_IMPACT) {
        const x = a / 16;
        const z = b / 16;
        this.impact(x, this.ground(x, z, 0) + 0.35, z, 1);
      } else if (type === EV_EXPLOSION) {
        if (c === PROJ_ROUND) continue; // world rounds: EV_ROUND_IMPACT
        const x = a / 16;
        const z = b / 16;
        const big =
          c === PROJ_MORTAR || c === PROJ_TORPEDO || c === PROJ_PLASMA || c === PROJ_MINE
            ? 1.4
            : c === PROJ_HEAVY || c === PROJ_HYPER || c === PROJ_GRENADE
              ? 1
              : 0;
        if (big > 0) this.explosion(x, this.ground(x, z, 0), z, big);
        else if (big === 0) this.impact(x, this.ground(x, z, 0) + 0.35, z, 1.2);
      } else if (type === EV_TRANSFORM) {
        this.beginMorph(a, b === 1, c / TICK_HZ);
      } else if (type === EV_DEATH) {
        if (c === ARCHETYPE.PROJECTILE || c === ARCHETYPE.CONSOLE) continue;
        if (!resolve(EV_DEATH, a, b, c, pose)) continue;
        const r = ARCHETYPE_RADIUS[c] ?? 0.6;
        const scale = Math.min(2.2, Math.max(0.9, r * 1.2));
        this.explosion(pose[0], this.ground(pose[0], pose[2], pose[1]), pose[2], scale);
      }
    }
  }

  // --- muzzle -------------------------------------------------------------------

  private muzzle(x: number, y: number, z: number, fx: number, fz: number, s: number): void {
    this.shots++;
    // Heavy: a big flash that lights the ground, lingering smoke, sparks.
    reset(SH_STAR, x, y, z);
    E.life = 0.08;
    E.size0 = 1.4 * s;
    E.size1 = 1.7 * s;
    colour0(1, 0.95, 0.8);
    colour1(1, 0.6, 0.2);
    this.emit(LAYER_ADD);
    reset(SH_FIRE, x + fx * 0.25 * s, y, z + fz * 0.25 * s);
    E.vx = fx * 3 * s;
    E.vz = fz * 3 * s;
    E.drag = 10;
    E.life = 0.12;
    E.size0 = 0.6 * s;
    E.size1 = 1.1 * s;
    colour0(1, 0.6, 0.2);
    colour1(0.7, 0.15, 0.02);
    this.emit(LAYER_ADD);
    const gy = this.ground(x, z, y - MUZZLE_HEIGHT);
    reset(SH_GROUND, x, gy, z);
    E.life = 0.12;
    E.size0 = 3.5 * s;
    E.size1 = 3.0 * s;
    E.alpha = 0.45;
    colour0(1, 0.6, 0.25);
    colour1(1, 0.4, 0.1);
    this.emit(LAYER_ADD);
    for (let k = 0; k < 4; k++) {
      reset(SH_STREAK, x, y, z);
      aimVel(fx, 0.25, fz, 0.7, rand(5, 11));
      E.life = rand(0.2, 0.4);
      E.size0 = 0.07;
      E.size1 = 0.05;
      E.stretch = 0.05;
      E.gravity = 10;
      E.bounce = 0.35;
      colour0(1, 0.85, 0.5);
      colour1(1, 0.35, 0.05);
      this.emit(LAYER_ADD);
    }
    if (s >= 0.8 || this.shots % 2 === 0) {
      for (let k = 0; k < 2; k++) {
        reset(SH_SMOKE, x + fx * 0.4, y, z + fz * 0.4);
        aimVel(fx, 0.6, fz, 0.5, rand(0.8, 1.6));
        E.life = rand(0.8, 1.2);
        E.size0 = 0.35 * s;
        E.size1 = 1.4 * s;
        E.drag = 2;
        E.gravity = -0.6;
        E.spin = rand(-1, 1);
        E.alpha = 0.4;
        colour0(0.5, 0.48, 0.45);
        colour1(0.35, 0.35, 0.36);
        E.fade = 0.5;
        this.emit(LAYER_ALPHA);
      }
    }
  }

  // --- impact -------------------------------------------------------------------

  private impact(x: number, y: number, z: number, s: number): void {
    // Dust and sparks: a flash, a few puffs of dust, a few sparks.
    reset(SH_GLOW, x, y, z);
    E.life = 0.08;
    E.size0 = 0.8 * s;
    E.size1 = 0.5 * s;
    colour0(1, 0.85, 0.5);
    colour1(1, 0.45, 0.1);
    this.emit(LAYER_ADD);
    for (let k = 0; k < 3; k++) {
      reset(SH_SMOKE, x + rand(-0.1, 0.1), y, z + rand(-0.1, 0.1));
      aimVel(0, 0.8, 0, 0.8, rand(0.8, 1.8) * s);
      E.life = rand(0.5, 0.8);
      E.size0 = 0.25 * s;
      E.size1 = 0.9 * s;
      E.drag = 3;
      E.spin = rand(-1.5, 1.5);
      E.alpha = 0.5;
      colour0(0.62, 0.55, 0.45);
      colour1(0.5, 0.47, 0.42);
      E.fade = 0.5;
      this.emit(LAYER_ALPHA);
    }
    for (let k = 0; k < 4; k++) {
      reset(SH_STREAK, x, y, z);
      aimVel(0, 0.7, 0, 1, rand(3, 7) * s);
      E.life = rand(0.15, 0.3);
      E.size0 = 0.05;
      E.size1 = 0.03;
      E.stretch = 0.05;
      E.gravity = 12;
      colour0(1, 0.85, 0.5);
      colour1(1, 0.4, 0.1);
      this.emit(LAYER_ADD);
    }
  }

  // --- explosion ----------------------------------------------------------------

  private fireball(x: number, y: number, z: number, s: number, n: number, delay: number): void {
    for (let k = 0; k < n; k++) {
      reset(SH_FIRE, x + rand(-0.4, 0.4) * s, y + rand(0.1, 0.6) * s, z + rand(-0.4, 0.4) * s);
      aimVel(0, 0.9, 0, 1, rand(0.8, 2.6) * s);
      E.delay = delay + rand(0, 0.08);
      E.life = rand(0.45, 0.75);
      E.size0 = rand(0.4, 0.7) * s;
      E.size1 = rand(1.1, 1.6) * s;
      E.drag = 3;
      E.gravity = -1.2;
      E.spin = rand(-1.2, 1.2);
      E.alpha = 0.7;
      colour0(1, 0.62, 0.22);
      colour1(0.55, 0.08, 0.02);
      E.fade = 2;
      this.emit(LAYER_ADD);
    }
  }

  private smoke(x: number, y: number, z: number, s: number, n: number, life: number, dark: number) {
    for (let k = 0; k < n; k++) {
      reset(SH_SMOKE, x + rand(-0.5, 0.5) * s, y + rand(0.3, 0.9) * s, z + rand(-0.5, 0.5) * s);
      aimVel(0, 1, 0, 0.7, rand(0.6, 1.6) * s);
      E.delay = rand(0.08, 0.25);
      E.life = life * rand(0.75, 1.15);
      E.size0 = 0.6 * s;
      E.size1 = rand(2.0, 2.8) * s;
      E.drag = 1.2;
      E.gravity = -0.5;
      E.spin = rand(-0.6, 0.6);
      E.alpha = 0.6;
      colour0(0.34 * dark, 0.31 * dark, 0.29 * dark);
      colour1(0.5, 0.49, 0.49);
      E.fade = 0.5;
      this.emit(LAYER_ALPHA);
    }
  }

  private sparks(x: number, y: number, z: number, s: number, n: number, speed: number): void {
    for (let k = 0; k < n; k++) {
      reset(SH_STREAK, x, y + 0.3 * s, z);
      aimVel(0, 0.8, 0, 1, rand(0.5, 1) * speed * s);
      E.life = rand(0.4, 0.9);
      E.size0 = 0.09;
      E.size1 = 0.05;
      E.stretch = 0.05;
      E.gravity = 10;
      E.bounce = 0.35;
      E.drag = 0.5;
      colour0(1, 0.9, 0.55);
      colour1(1, 0.3, 0.05);
      this.emit(LAYER_ADD);
    }
  }

  private flash(x: number, y: number, z: number, s: number, life: number): void {
    reset(SH_STAR, x, y + 0.5 * s, z);
    E.life = life;
    E.size0 = 1.7 * s;
    E.size1 = 2.2 * s;
    E.alpha = 0.85;
    colour0(1, 0.95, 0.8);
    colour1(1, 0.6, 0.25);
    this.emit(LAYER_ADD);
  }

  private groundGlow(x: number, y: number, z: number, s: number, life: number): void {
    reset(SH_GROUND, x, y, z);
    E.life = life;
    E.size0 = 5 * s;
    E.size1 = 4 * s;
    E.alpha = 0.4;
    colour0(1, 0.6, 0.25);
    colour1(0.8, 0.25, 0.05);
    E.fade = 0.5;
    this.emit(LAYER_ADD);
  }

  private explosion(x: number, gy: number, z: number, s: number): void {
    // Cinematic: flash, a cluster of fire, two late bursts, sparks, rising
    // embers, a ring, and a thick column of smoke.
    this.flash(x, gy, z, s * 1.2, 0.12);
    this.groundGlow(x, gy, z, s, 0.6);
    reset(SH_RING, x, gy, z);
    E.life = 0.5;
    E.size0 = 0.4 * s;
    E.size1 = 4.5 * s;
    E.alpha = 0.7;
    colour0(1, 0.85, 0.6);
    colour1(1, 0.4, 0.1);
    E.fade = 0.5;
    this.emit(LAYER_ADD);
    this.fireball(x, gy, z, s, 8, 0);
    for (let k = 0; k < 2; k++) {
      const ox = rand(-0.9, 0.9) * s;
      const oz = rand(-0.9, 0.9) * s;
      this.fireball(x + ox, gy + 0.3 * s, z + oz, s * 0.6, 3, 0.14 + k * 0.14);
      reset(SH_STAR, x + ox, gy + 0.8 * s, z + oz);
      E.delay = 0.14 + k * 0.14;
      E.life = 0.08;
      E.size0 = 1.6 * s;
      E.size1 = 2 * s;
      colour0(1, 0.9, 0.7);
      colour1(1, 0.55, 0.2);
      this.emit(LAYER_ADD);
    }
    this.sparks(x, gy, z, s, 22, 12);
    for (let k = 0; k < 12; k++) {
      reset(SH_GLOW, x + rand(-0.6, 0.6) * s, gy + rand(0.3, 1.2) * s, z + rand(-0.6, 0.6) * s);
      aimVel(0, 1, 0, 0.8, rand(1, 3));
      E.delay = rand(0.1, 0.35);
      E.life = rand(1.0, 1.8);
      E.size0 = 0.14;
      E.size1 = 0.06;
      E.drag = 1;
      E.gravity = -0.8;
      colour0(1, 0.75, 0.3);
      colour1(1, 0.25, 0.02);
      this.emit(LAYER_ADD);
    }
    this.smoke(x, gy, z, s * 1.15, 8, 2.8, 0.8);
  }

  // --- transform ----------------------------------------------------------------

  /** A mech starts changing form: its effects follow it for `span` seconds. */
  private beginMorph(entity: number, hover: boolean, span: number): void {
    if (this.transformStyle === "off" || span <= 0) return;
    let slot = 0;
    for (let k = 0; k < MORPH_MAX; k++) {
      if (this.morphEntity[k] === entity) {
        slot = k;
        break;
      }
      if (this.morphEntity[k] < 0) slot = k;
    }
    this.morphEntity[slot] = entity;
    this.morphHover[slot] = hover ? 1 : 0;
    this.morphAge[slot] = -1; // its first step is the start
    this.morphSpan[slot] = span;
  }

  /** Steps every transform in flight by `dt` seconds at its mech's drawn pose. */
  private stepMorphs(dt: number): void {
    const poses = this.poses;
    for (let k = 0; k < MORPH_MAX; k++) {
      const entity = this.morphEntity[k];
      if (entity < 0) continue;
      if (!poses || !poses.live[entity]) {
        this.morphEntity[k] = -1;
        continue;
      }
      const o = entity * POSE_STRIDE;
      const x = poses.table[o];
      const y = poses.table[o + 1];
      const z = poses.table[o + 2];
      const gy = this.ground(x, z, y);
      const hover = this.morphHover[k] === 1;
      const span = this.morphSpan[k];
      const start = this.morphAge[k] < 0;
      const t0 = start ? 0 : this.morphAge[k];
      const t1 = Math.min(t0 + dt, span);
      const end = t1 >= span;
      this.morphAge[k] = t1;
      if (end) this.morphEntity[k] = -1;
      const style = this.transformStyle;
      const all = style === "all";
      if (all || style === "energy") this.morphEnergy(x, y, z, gy, t0, t1, span, start, end);
      if (all || style === "thrust") this.morphThrust(x, y, z, gy, hover, t0, t1, span, start, end);
      if (all || style === "shock") this.morphShock(x, y, z, gy, t0, t1, start, end);
    }
  }

  /**
   * "Energy": the mech charges in a column of blue light. Rings close in on it,
   * sparks climb its hull, and the change ends in a flash and a ring.
   */
  private morphEnergy(
    x: number,
    y: number,
    z: number,
    gy: number,
    t0: number,
    t1: number,
    span: number,
    start: boolean,
    end: boolean,
  ): void {
    if (start) {
      reset(SH_STAR, x, y + 1.1, z);
      E.life = 0.14;
      E.size0 = 1.6;
      E.size1 = 2.4;
      colour0(0.75, 0.95, 1);
      colour1(0.2, 0.5, 1);
      this.emit(LAYER_ADD);
      reset(SH_GROUND, x, gy, z);
      E.life = span;
      E.size0 = 3.2;
      E.size1 = 5.5;
      E.alpha = 0.5;
      E.fade = 2;
      colour0(0.25, 0.6, 1);
      colour1(0.4, 0.85, 1);
      this.emit(LAYER_ADD);
    }
    // A ring closing in every 0.3 s.
    for (let n = due(t0, t1, 1 / 0.3, start); n > 0; n--) {
      reset(SH_RING, x, gy, z);
      E.life = 0.34;
      E.size0 = 5;
      E.size1 = 1.1;
      E.alpha = 0.7;
      E.fade = 0.5;
      colour0(0.2, 0.5, 1);
      colour1(0.7, 0.95, 1);
      this.emit(LAYER_ADD);
    }
    const ramp = 0.5 + t1 / span;
    for (let n = due(t0, t1, 46 * ramp, false); n > 0; n--) {
      const a = rand(0, Math.PI * 2);
      const r = rand(0.5, 1.1);
      reset(SH_STREAK, x + Math.cos(a) * r, y + rand(0.1, 1.2), z + Math.sin(a) * r);
      E.vx = -Math.cos(a) * rand(0.2, 1.2);
      E.vz = -Math.sin(a) * rand(0.2, 1.2);
      E.vy = rand(2.5, 6);
      E.life = rand(0.22, 0.45);
      E.size0 = 0.07;
      E.size1 = 0.03;
      E.stretch = 0.09;
      colour0(0.8, 0.97, 1);
      colour1(0.15, 0.4, 1);
      this.emit(LAYER_ADD);
    }
    for (let n = due(t0, t1, 9, false); n > 0; n--) {
      reset(SH_GLOW, x + rand(-0.5, 0.5), y + rand(0.5, 1.7), z + rand(-0.5, 0.5));
      E.life = rand(0.12, 0.2);
      E.size0 = rand(0.5, 0.9);
      E.size1 = 0.2;
      E.alpha = 0.55;
      colour0(0.6, 0.9, 1);
      colour1(0.2, 0.45, 1);
      this.emit(LAYER_ADD);
    }
    if (end) {
      reset(SH_STAR, x, y + 1.1, z);
      E.life = 0.2;
      E.size0 = 3.4;
      E.size1 = 1.6;
      colour0(0.9, 1, 1);
      colour1(0.25, 0.55, 1);
      this.emit(LAYER_ADD);
      reset(SH_RING, x, gy, z);
      E.life = 0.4;
      E.size0 = 1.2;
      E.size1 = 8;
      E.fade = 0.6;
      colour0(0.8, 0.97, 1);
      colour1(0.15, 0.4, 1);
      this.emit(LAYER_ADD);
      reset(SH_GROUND, x, gy, z);
      E.life = 0.3;
      E.size0 = 6;
      E.size1 = 7;
      E.alpha = 0.7;
      colour0(0.6, 0.9, 1);
      colour1(0.15, 0.4, 1);
      this.emit(LAYER_ADD);
      for (let n = 0; n < 18; n++) {
        reset(SH_STREAK, x, y + 1, z);
        aimVel(0, 0.35, 0, 1, rand(5, 11));
        E.life = rand(0.3, 0.6);
        E.size0 = 0.07;
        E.size1 = 0.03;
        E.stretch = 0.06;
        E.gravity = 9;
        E.bounce = 0.4;
        colour0(0.85, 0.98, 1);
        colour1(0.2, 0.45, 1);
        this.emit(LAYER_ADD);
      }
    }
  }

  /**
   * "Thrust": the machine works. Rising to hover, its jets light the ground
   * and blow the dust out from under it; dropping to its legs, sparks fall
   * from the joints and it lands in a ring of dust.
   */
  private morphThrust(
    x: number,
    y: number,
    z: number,
    gy: number,
    hover: boolean,
    t0: number,
    t1: number,
    span: number,
    start: boolean,
    end: boolean,
  ): void {
    const u = t1 / span;
    if (hover) {
      // The jets' light under the hull, flickering, stronger as they spool up.
      for (let n = due(t0, t1, 24, start); n > 0; n--) {
        reset(SH_GROUND, x + rand(-0.15, 0.15), gy, z + rand(-0.15, 0.15));
        E.life = 0.1;
        E.size0 = 2.2 + 2.2 * u;
        E.size1 = 2 + 2 * u;
        E.alpha = 0.3 + 0.35 * u;
        colour0(1, 0.7, 0.3);
        colour1(1, 0.4, 0.1);
        this.emit(LAYER_ADD);
      }
      for (let n = due(t0, t1, 14 + 30 * u, false); n > 0; n--) {
        const a = rand(0, Math.PI * 2);
        reset(SH_SMOKE, x + Math.cos(a) * 0.5, gy + 0.15, z + Math.sin(a) * 0.5);
        const v = rand(3, 6.5) * (0.5 + u);
        E.vx = Math.cos(a) * v;
        E.vz = Math.sin(a) * v;
        E.vy = rand(0.1, 0.7);
        E.drag = 3.2;
        E.life = rand(0.6, 1.1);
        E.size0 = 0.3;
        E.size1 = rand(1.1, 1.9);
        E.spin = rand(-1.5, 1.5);
        E.alpha = 0.42;
        E.fade = 0.5;
        colour0(0.66, 0.6, 0.5);
        colour1(0.5, 0.47, 0.43);
        this.emit(LAYER_ALPHA);
      }
      for (let n = due(t0, t1, 16 * u, false); n > 0; n--) {
        reset(SH_FIRE, x + rand(-0.4, 0.4), y + 0.25, z + rand(-0.4, 0.4));
        E.vy = -rand(1.5, 3);
        E.life = 0.14;
        E.size0 = 0.35;
        E.size1 = 0.7;
        colour0(1, 0.7, 0.3);
        colour1(0.8, 0.2, 0.03);
        this.emit(LAYER_ADD);
      }
    } else {
      for (let n = due(t0, t1, 30, false); n > 0; n--) {
        const a = rand(0, Math.PI * 2);
        reset(SH_STREAK, x + Math.cos(a) * 0.5, y + rand(0.5, 1.3), z + Math.sin(a) * 0.5);
        aimVel(Math.cos(a), 0.2, Math.sin(a), 0.6, rand(2, 6));
        E.life = rand(0.3, 0.6);
        E.size0 = 0.06;
        E.size1 = 0.03;
        E.stretch = 0.05;
        E.gravity = 12;
        E.bounce = 0.4;
        colour0(1, 0.88, 0.55);
        colour1(1, 0.35, 0.05);
        this.emit(LAYER_ADD);
      }
      for (let n = due(t0, t1, 7, start); n > 0; n--) {
        reset(SH_SMOKE, x + rand(-0.4, 0.4), y + rand(0.4, 1.2), z + rand(-0.4, 0.4));
        E.vy = rand(0.5, 1.2);
        E.life = rand(0.6, 1);
        E.size0 = 0.3;
        E.size1 = 1.1;
        E.drag = 1.5;
        E.spin = rand(-1, 1);
        E.alpha = 0.3;
        E.fade = 0.5;
        colour0(0.5, 0.48, 0.46);
        colour1(0.36, 0.36, 0.37);
        this.emit(LAYER_ALPHA);
      }
    }
    if (end) {
      // Settled: a ring of dust, thrown wider by the landing than by the lift.
      const s = hover ? 0.8 : 1.25;
      reset(SH_RING, x, gy, z);
      E.life = 0.45;
      E.size0 = 1;
      E.size1 = 6.5 * s;
      E.alpha = 0.5;
      E.fade = 0.6;
      colour0(0.85, 0.78, 0.65);
      colour1(0.6, 0.56, 0.5);
      this.emit(LAYER_ADD);
      for (let n = 0; n < 14; n++) {
        const a = (n / 14) * Math.PI * 2 + rand(-0.2, 0.2);
        reset(SH_SMOKE, x + Math.cos(a) * 0.6, gy + 0.2, z + Math.sin(a) * 0.6);
        const v = rand(3.5, 6) * s;
        E.vx = Math.cos(a) * v;
        E.vz = Math.sin(a) * v;
        E.vy = rand(0.3, 1);
        E.drag = 3;
        E.life = rand(0.8, 1.3);
        E.size0 = 0.4;
        E.size1 = rand(1.4, 2.2) * s;
        E.spin = rand(-1.5, 1.5);
        E.alpha = 0.5;
        E.fade = 0.5;
        colour0(0.66, 0.6, 0.5);
        colour1(0.5, 0.47, 0.43);
        this.emit(LAYER_ALPHA);
      }
      if (!hover) this.sparks(x, gy, z, 0.8, 10, 7);
    }
  }

  /**
   * "Shock": short and hard. A white flash and two rings at the start, the
   * hull pulsing while it changes, a second flash with embers at the end.
   */
  private morphShock(
    x: number,
    y: number,
    z: number,
    gy: number,
    t0: number,
    t1: number,
    start: boolean,
    end: boolean,
  ): void {
    if (start) {
      reset(SH_STAR, x, y + 1.1, z);
      E.life = 0.16;
      E.size0 = 4;
      E.size1 = 2;
      colour0(1, 1, 1);
      colour1(0.5, 0.75, 1);
      this.emit(LAYER_ADD);
      for (let k = 0; k < 2; k++) {
        reset(SH_RING, x, gy, z);
        E.delay = k * 0.12;
        E.life = 0.5;
        E.size0 = 1;
        E.size1 = 10 - k * 3;
        E.fade = 0.6;
        colour0(0.9, 0.97, 1);
        colour1(0.3, 0.55, 1);
        this.emit(LAYER_ADD);
      }
      reset(SH_GROUND, x, gy, z);
      E.life = 0.35;
      E.size0 = 7;
      E.size1 = 5;
      E.alpha = 0.8;
      colour0(0.8, 0.9, 1);
      colour1(0.3, 0.5, 1);
      this.emit(LAYER_ADD);
      this.smoke(x, gy, z, 0.7, 5, 1.2, 0.35);
    }
    for (let n = due(t0, t1, 1 / 0.17, false); n > 0; n--) {
      reset(SH_GLOW, x, y + 1, z);
      E.life = 0.17;
      E.size0 = 1.5;
      E.size1 = 2.6;
      E.alpha = 0.32;
      colour0(0.7, 0.85, 1);
      colour1(0.3, 0.5, 1);
      this.emit(LAYER_ADD);
    }
    for (let n = due(t0, t1, 12, false); n > 0; n--) {
      reset(SH_GLOW, x + rand(-0.7, 0.7), y + rand(0.2, 1.4), z + rand(-0.7, 0.7));
      aimVel(0, 1, 0, 0.6, rand(0.8, 2));
      E.life = rand(0.5, 0.9);
      E.size0 = 0.12;
      E.size1 = 0.05;
      E.gravity = -0.6;
      colour0(0.85, 0.95, 1);
      colour1(0.3, 0.5, 1);
      this.emit(LAYER_ADD);
    }
    if (end) {
      reset(SH_STAR, x, y + 1.1, z);
      E.life = 0.12;
      E.size0 = 2.6;
      E.size1 = 1.4;
      colour0(1, 1, 1);
      colour1(0.5, 0.75, 1);
      this.emit(LAYER_ADD);
      reset(SH_RING, x, gy, z);
      E.life = 0.35;
      E.size0 = 0.8;
      E.size1 = 5.5;
      E.fade = 0.6;
      colour0(0.9, 0.97, 1);
      colour1(0.3, 0.55, 1);
      this.emit(LAYER_ADD);
      for (let n = 0; n < 12; n++) {
        reset(SH_GLOW, x + rand(-0.5, 0.5), y + rand(0.3, 1.3), z + rand(-0.5, 0.5));
        aimVel(0, 1, 0, 0.8, rand(1, 3));
        E.life = rand(0.8, 1.4);
        E.size0 = 0.13;
        E.size1 = 0.05;
        E.drag = 1;
        E.gravity = -0.8;
        colour0(0.85, 0.95, 1);
        colour1(0.3, 0.5, 1);
        this.emit(LAYER_ADD);
      }
    }
  }

  /** Ages every particle by the sim's `dtSec` and writes the buffers (once a frame). */
  update(dtSec: number, view: FxView): void {
    void view;
    if (this.on) this.stepMorphs(Math.min(dtSec, 0.1));
    if (this.add.count + this.alpha.count === 0) {
      this.add.layer.mesh.visible = false;
      this.alpha.layer.mesh.visible = false;
      return;
    }
    const dt = Math.min(dtSec, 0.1);
    this.add.update(dt, this.groundAt);
    this.alpha.update(dt, this.groundAt);
    this.add.write();
    this.alpha.write();
  }

  get enabled(): boolean {
    return this.on;
  }

  /** The Preferences switch, live: off drops everything in flight. */
  set enabled(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    if (!on) this.reset();
  }

  reset(): void {
    this.morphEntity.fill(-1);
    this.add.count = 0;
    this.alpha.count = 0;
    this.add.layer.mesh.visible = false;
    this.alpha.layer.mesh.visible = false;
  }
}
