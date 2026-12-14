// Weapon-effect clips for side-by-side comparison: boots a solo match on La
// Cantina, freezes the frame loop, lines up enemy tanks in front of the player's
// mech, and fires the Mini Gun and two Hell Fire rockets at them, stepping the
// sim one tick per captured frame. Every variant replays the same ticks (the
// sim is deterministic and frozen as soon as it exists), so only the drawing
// differs. Each variant is a query string appended to the URL; the frames are
// encoded with ffmpeg into one mp4 per variant.
//
//   bun run verify:fxclips                       # with and without the enhanced layer
//   FX_CLIPS="orig:Original=fxplus=off" bun run verify:fxclips
//   FX_CLIPS_GRID="compare=orig,new"             # side by side, labelled
//
// A variant is `name[:label]=query`. FX_CLIPS_GRID composes recorded clips
// (`out=a,b[,c,d];out2=...`) into one labelled mp4 each, side by side or 2 x 2;
// FX_CLIPS_RECORD=0 skips the recording and composes what is on disk.
// FX_CLIPS_OUT chooses where the mp4s land (default docs/verification/fx-clips).

import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { launchBrowser, newHarnessContext, ROOT, startDevServer } from "./browserLaunch";

const PORT = Number(process.env.FX_CLIPS_PORT ?? "5186");
const OUT = process.env.FX_CLIPS_OUT ?? join(ROOT, "docs", "verification", "fx-clips");
const MAP_ID = process.env.FX_CLIPS_MAP ?? "la-cantina";
const WIDTH = Number(process.env.FX_CLIPS_WIDTH ?? "960");
const HEIGHT = Number(process.env.FX_CLIPS_HEIGHT ?? "540");

/** The tick every clip starts from (past any tick a load runs before the freeze). */
const START_TICK = 60;

/** The WASD preset's fire keys and its transform key (input/bindings.ts WASD_PRESET). */
const KEY = { gun: "KeyJ", heavy: "KeyK", special: "KeyL", transform: "KeyT" };

/** One beat of the script: hold `key` (or nothing) for `ticks` sim ticks. */
interface Beat {
  readonly key: string | null;
  readonly ticks: number;
}

/** Which tank the mech faces during a beat is set by `aim` (index into the line-up). */
interface Scene {
  readonly name: string;
  readonly beats: readonly (Beat & { readonly aim: number })[];
  /** Where the mech stands (sim x, y) and the way it faces (sim yaw). */
  readonly at: readonly [number, number];
  readonly yaw: number;
  /** Tanks ahead: metres along the facing, metres to its left, hit points. */
  readonly tanks: readonly (readonly [number, number, number])[];
  /** Camera offset from the mech (along, up, left), and the look-at point's. */
  readonly eye: readonly [number, number, number];
  readonly look: readonly [number, number, number];
}

const SCENES: Record<string, Scene> = {
  // Everything in one take: the gun, two rockets, three deaths.
  combat: {
    name: "combat",
    // Player 1's own spawn, facing out of its base.
    at: [111.968, 155],
    yaw: -Math.PI / 2,
    tanks: [
      [7, -1.5, 12],
      [8.5, 1, 20],
      [9.5, 2.5, 5],
    ],
    beats: [
      { key: null, ticks: 6, aim: 0 },
      { key: KEY.gun, ticks: 34, aim: 0 },
      { key: null, ticks: 18, aim: 1 },
      { key: KEY.heavy, ticks: 3, aim: 1 },
      { key: null, ticks: 40, aim: 2 },
      { key: KEY.heavy, ticks: 3, aim: 2 },
      { key: null, ticks: 70, aim: 2 },
    ],
    eye: [-4.5, 8, -1.8],
    look: [3.6, 0, 0.6],
  },
  // The mech alone: to hover and back to its legs (FX_CLIPS_SCENE=transform).
  transform: {
    name: "transform",
    at: [111.968, 155],
    yaw: -Math.PI / 2,
    tanks: [],
    beats: [
      { key: null, ticks: 8, aim: 0 },
      { key: KEY.transform, ticks: 2, aim: 0 },
      { key: null, ticks: 62, aim: 0 },
      { key: KEY.transform, ticks: 2, aim: 0 },
      { key: null, ticks: 66, aim: 0 },
    ],
    eye: [6.5, 4.2, -3.2],
    look: [0, 1, 0],
  },
};

interface Sim {
  tick: number;
  avatarId: Int32Array;
  ent: {
    alive: Uint8Array;
    hp: Float32Array;
    posX: Float32Array;
    posY: Float32Array;
    height: Float32Array;
    yaw: Float32Array;
    aimX: Float32Array;
    aimY: Float32Array;
    mode: Uint8Array;
  };
}
type Dbg = {
  metropolisSim: Sim;
  metropolisStep: (t: number) => number;
  metropolisPause: (p: boolean) => void;
  metropolisSpawn: (archetype: number, team: number, x: number, y: number) => number;
  metropolisSetCamera: (...a: number[]) => boolean;
};

async function record(page: Page, base: string, scene: Scene, query: string, dir: string) {
  await page.goto(
    `${base}/?map=${MAP_ID}&debug&cam=orbit&opponent=idle&fog=off&hud=off${query ? `&${query}` : ""}`,
    { waitUntil: "networkidle", timeout: 90000 },
  );
  await page.waitForFunction(() => !!(globalThis as unknown as Partial<Dbg>).metropolisStep, {
    timeout: 60000,
  });
  // Frozen at once, then stepped to one fixed tick: the frame loop ran a
  // different number of ticks before the freeze on every load, and the sim
  // is deterministic, so from START_TICK on every variant replays the same
  // battle. Then the arena's assets get time to arrive.
  const tick = await page.evaluate((t) => {
    const g = globalThis as unknown as Dbg;
    g.metropolisPause(true);
    const now = g.metropolisSim.tick;
    return now < t ? g.metropolisStep(t - now) : now;
  }, START_TICK);
  if (tick !== START_TICK) throw new Error(`froze at tick ${tick}, past ${START_TICK}`);
  await page.waitForTimeout(2500);
  await page.mouse.click(10, 10);
  // The picture only: every DOM overlay (HUD, debug legend) hidden.
  await page.addStyleTag({
    content: "body *{visibility:hidden!important} canvas{visibility:visible!important}",
  });
  // Park the other mech far away and line the tanks up ahead.
  const ids = await page.evaluate(
    ([tanks, at, yaw]) => {
      const g = globalThis as unknown as Dbg;
      const sim = g.metropolisSim;
      const e = sim.ent;
      const a = sim.avatarId[0];
      const b = sim.avatarId[1];
      const fx = Math.cos(yaw);
      const fy = Math.sin(yaw);
      e.posX[a] = at[0];
      e.posY[a] = at[1];
      e.yaw[a] = yaw;
      e.aimX[a] = fx;
      e.aimY[a] = fy;
      if (b >= 0) {
        e.posX[b] = e.posX[a] - 40;
        e.posY[b] = e.posY[a] - 40;
      }
      const out: number[] = [];
      for (const [dx, dy, hp] of tanks) {
        // Left of the facing is (fy, -fx) in the sim's x/y (three's x/z).
        const x = e.posX[a] + fx * dx + fy * dy;
        const y = e.posY[a] + fy * dx - fx * dy;
        const id = g.metropolisSpawn(1, 1, x, y);
        if (id >= 0) e.hp[id] = hp;
        out.push(id, x, y);
      }
      g.metropolisStep(1);
      return out;
    },
    [scene.tanks, scene.at, scene.yaw] as unknown as [
      [number, number, number][],
      [number, number],
      number,
    ],
  );
  const fx = Math.cos(scene.yaw);
  const fz = Math.sin(scene.yaw);
  const local = (v: readonly [number, number, number]) =>
    [fx * v[0] + fz * v[2], v[1], fz * v[0] - fx * v[2]] as const;
  const eye = local(scene.eye);
  const look = local(scene.look);
  const [ax, ah, az] = await page.evaluate(() => {
    const sim = (globalThis as unknown as Dbg).metropolisSim;
    const a = sim.avatarId[0];
    return [sim.ent.posX[a], sim.ent.height[a], sim.ent.posY[a]];
  });
  await page.evaluate(
    (p) => (globalThis as unknown as Dbg).metropolisSetCamera(...p),
    [ax + eye[0], ah + eye[1], az + eye[2], ax + look[0], ah + look[1], az + look[2]],
  );
  if (process.env.FX_CLIPS_PROBE) {
    console.log("ids", ids, "avatar", ax, ah, az, "eye", eye, "look", look);
    await page.evaluate(() => (globalThis as unknown as Dbg).metropolisStep(10));
    const after = await page.evaluate(() => {
      const sim = (globalThis as unknown as Dbg).metropolisSim;
      const a = sim.avatarId[0];
      return [a, sim.ent.posX[a], sim.ent.height[a], sim.ent.posY[a]];
    });
    console.log("after 10", after);
    await page.screenshot({ path: join(dir, "probe.png") });
    return 0;
  }
  let frame = 0;
  const shoot = async () => {
    // One drawn frame after the step (DOM types are not in this package's lib).
    await page.evaluate(
      () =>
        new Promise((r) =>
          (
            globalThis as unknown as { requestAnimationFrame: (f: () => void) => void }
          ).requestAnimationFrame(() => r(null)),
        ),
    );
    await page.screenshot({ path: join(dir, `f${String(frame++).padStart(4, "0")}.png`) });
  };
  for (const beat of scene.beats) {
    if (beat.key) await page.keyboard.down(beat.key);
    for (let t = 0; t < beat.ticks; t++) {
      // Hold the tanks in place and face the mech at this beat's target.
      await page.evaluate(
        ([list, aim]) => {
          const g = globalThis as unknown as Dbg;
          const e = g.metropolisSim.ent;
          const a = g.metropolisSim.avatarId[0];
          for (let i = 0; i < list.length; i += 3) {
            const id = list[i];
            if (id >= 0 && e.alive[id]) {
              e.posX[id] = list[i + 1];
              e.posY[id] = list[i + 2];
            }
          }
          const tid = list[aim * 3];
          if (tid !== undefined && tid >= 0 && e.alive[tid]) {
            const dx = e.posX[tid] - e.posX[a];
            const dy = e.posY[tid] - e.posY[a];
            const l = Math.sqrt(dx * dx + dy * dy) || 1;
            e.yaw[a] = Math.atan2(dy, dx);
            e.aimX[a] = dx / l;
            e.aimY[a] = dy / l;
          }
          g.metropolisStep(1);
        },
        [ids, beat.aim] as [number[], number],
      );
      await shoot();
    }
    if (beat.key) await page.keyboard.up(beat.key);
  }
  return frame;
}

function encode(dir: string, out: string): void {
  const r = Bun.spawnSync([
    "ffmpeg",
    "-y",
    "-loglevel",
    "error",
    "-framerate",
    "30",
    "-i",
    join(dir, "f%04d.png"),
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "18",
    out,
  ]);
  if (r.exitCode !== 0) throw new Error(`ffmpeg failed: ${r.stderr.toString()}`);
}

const FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf";

/** ffmpeg's drawtext wants ':' and '\'' escaped. */
function escapeText(t: string): string {
  return t.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\u2019");
}

/** Four clips into one 2 x 2 mp4, each labelled in its top-left corner. */
function grid(files: readonly string[], labels: readonly string[], out: string): void {
  const args = ["ffmpeg", "-y", "-loglevel", "error"];
  for (const f of files) args.push("-i", f);
  const parts: string[] = [];
  for (let i = 0; i < files.length; i++) {
    parts.push(
      `[${i}:v]drawtext=fontfile=${FONT}:text='${escapeText(labels[i] ?? "")}':x=14:y=12:` +
        `fontsize=30:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw=8[v${i}]`,
    );
  }
  const n = files.length;
  const layout = n === 4 ? "0_0|w0_0|0_h0|w0_h0" : n === 2 ? "0_0|w0_0" : "0_0|w0_0|w0+w1_0";
  parts.push(`${files.map((_, i) => `[v${i}]`).join("")}xstack=inputs=${n}:layout=${layout}[out]`);
  args.push("-filter_complex", parts.join(";"), "-map", "[out]");
  args.push("-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", out);
  const r = Bun.spawnSync(args);
  if (r.exitCode !== 0) throw new Error(`ffmpeg grid failed: ${r.stderr.toString()}`);
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const scene = SCENES[process.env.FX_CLIPS_SCENE ?? "combat"];
  if (!scene) throw new Error("unknown FX_CLIPS_SCENE");
  const variants = (process.env.FX_CLIPS ?? "orig:Original=fxplus=off;new:Enhanced=")
    .split(";")
    .filter(Boolean)
    .map((s) => {
      const i = s.indexOf("=");
      const head = s.slice(0, i);
      const c = head.indexOf(":");
      const name = c < 0 ? head : head.slice(0, c);
      const label = c < 0 ? head : head.slice(c + 1);
      return [name, s.slice(i + 1), label] as const;
    });
  const labelOf = new Map(variants.map(([n, , l]) => [n, l]));
  const composeAll = (): void => {
    for (const spec of (process.env.FX_CLIPS_GRID ?? "compare=orig,new")
      .split(";")
      .filter(Boolean)) {
      const [out, list] = spec.split("=");
      const names = (list ?? "").split(",");
      const file = join(OUT, `${scene.name}-${out}.mp4`);
      grid(
        names.map((n) => join(OUT, `${scene.name}-${n}.mp4`)),
        names.map((n) => labelOf.get(n) ?? n),
        file,
      );
      console.log(`grid ${out} -> ${file}`);
    }
  };
  if (process.env.FX_CLIPS_RECORD === "0") {
    composeAll();
    return;
  }
  const dev = await startDevServer(PORT);
  const browser = await launchBrowser();
  const context = await newHarnessContext(browser, { width: WIDTH, height: HEIGHT });
  const errors: string[] = [];
  try {
    for (const [name, query] of variants) {
      if (process.env.FX_CLIPS_ONLY && !process.env.FX_CLIPS_ONLY.split(",").includes(name)) {
        continue;
      }
      const page = await context.newPage();
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(`${name}: ${m.text()}`);
      });
      page.on("pageerror", (e) => errors.push(`${name}: ${String(e)}`));
      const dir = join(OUT, `.frames-${scene.name}-${name}`);
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir, { recursive: true });
      const n = await record(page, dev.base, scene, query, dir);
      const file = join(OUT, `${scene.name}-${name}.mp4`);
      encode(dir, file);
      rmSync(dir, { recursive: true, force: true });
      console.log(`${name}: ${n} frames -> ${file}`);
      await page.close();
    }
  } finally {
    await browser.close();
    await dev.stop();
  }
  composeAll();
  if (errors.length) console.error(`console/page errors: ${errors.join(" | ")}`);
  process.exit(errors.length ? 1 : 0);
}

await main();
