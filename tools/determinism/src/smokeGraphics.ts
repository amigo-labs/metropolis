// The smoke test's checks of the graphics of ADR-008 on the BUILT
// client, on real pixels: one paused match, one camera, the canvas read back
// with a switch off and on. Run by clientSmoke.ts.

import type { Browser, Page } from "playwright-core";
import { newHarnessContext, waitForHooks } from "./browserLaunch";

const WIDTH = 480;
const HEIGHT = 300;
/** START's neighbour PREFERENCES (frontendData: main_offline, panel 5). */
const PREFERENCES = 'button[data-fe="main_offline:5"]';

interface Switches {
  readonly bloom?: boolean;
  readonly shadows?: boolean;
  readonly effects?: boolean;
}
interface Hooks {
  metropolisPause(paused: boolean): void;
  metropolisSnap(): void;
  metropolisGfx(on: Switches): void;
  metropolisBlast(x: number, z: number): void;
  metropolisSetCamera(px: number, py: number, pz: number, x: number, y: number, z: number): boolean;
  readonly metropolisSim: {
    readonly avatarId: Int32Array;
    readonly ent: { readonly [k in "posX" | "posY" | "height"]: Float32Array };
  };
}

/** Flips switches. */
async function gfx(page: Page, on: Switches): Promise<void> {
  await page.evaluate((o) => (globalThis as unknown as Hooks).metropolisGfx(o), on);
}

/** The canvas as the player sees it, RGBA, after the next frames are drawn. */
async function grab(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(
    async ([w, h]) => {
      const g = globalThis as unknown as {
        requestAnimationFrame(f: () => void): void;
        btoa(s: string): string;
        document: {
          querySelector(s: string): unknown;
          createElement(t: string): {
            width: number;
            height: number;
            getContext(t: string): {
              drawImage(c: unknown, x: number, y: number, w: number, h: number): void;
              getImageData(x: number, y: number, w: number, h: number): { data: Uint8Array };
            };
          };
        };
      };
      for (let i = 0; i < 3; i++) await new Promise<void>((r) => g.requestAnimationFrame(r));
      const copy = g.document.createElement("canvas");
      copy.width = w;
      copy.height = h;
      const ctx = copy.getContext("2d");
      ctx.drawImage(g.document.querySelector("canvas"), 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;
      let s = "";
      for (let i = 0; i < data.length; i += 8192) {
        s += String.fromCharCode(...data.subarray(i, i + 8192));
      }
      return g.btoa(s);
    },
    [WIDTH, HEIGHT] as const,
  );
  return Buffer.from(base64, "base64");
}

/**
 * unit-shadows.md AC-02: `on` is `off` but for a darker patch, whose full shadow
 * keeps 35 to 75 % of the display value.
 */
function compareShadow(off: Buffer, on: Buffer, failures: string[]): void {
  const ratios: number[] = [];
  let lighter = 0;
  for (let i = 0; i < off.length; i += 4) {
    const a = off[i] + off[i + 1] + off[i + 2];
    const b = on[i] + on[i + 1] + on[i + 2];
    if (b > a + 9) lighter++;
    // Dark texels say little about a ratio.
    if (a > 90 && b < a * 0.85) ratios.push(b / a);
  }
  ratios.sort((x, y) => x - y);
  // The darkest quarter is clear of the soft edge.
  const full = ratios[Math.floor(ratios.length / 8)] ?? 1;
  console.log(
    `graphics: the mech's shadow covers ${ratios.length} pixels and keeps ${(full * 100).toFixed(0)} %`,
  );
  if (ratios.length < 150) failures.push("graphics: the mech throws no shadow on the arena");
  else if (full < 0.35 || full > 0.75) failures.push(`graphics: a shadow keeps ${full}`);
  if (lighter > 0) failures.push(`graphics: shadows lighten ${lighter} pixels`);
}

/**
 * effect-light.md AC-02, AC-05, AC-06 on a paused match: a blast's particles are
 * born invisible and the pause keeps them so, which leaves its light alone. It
 * burns 1 m over the floor.
 */
async function checkEffectLight(page: Page, off: Buffer, failures: string[]): Promise<void> {
  await gfx(page, { effects: true });
  await page.evaluate(() => {
    const g = globalThis as unknown as Hooks;
    const { avatarId, ent } = g.metropolisSim;
    g.metropolisBlast(ent.posX[avatarId[0]] - 1.5, ent.posY[avatarId[0]] - 1.5);
  });
  const lit = await grab(page);
  let gain = 0;
  let bright = 0;
  let darker = 0;
  for (let i = 0; i < off.length; i += 4) {
    const red = lit[i] - off[i];
    if (red < -3) darker++;
    // Mid-grey: neither channel far from the others, around half.
    const [lo, hi] = [
      Math.min(off[i], off[i + 1], off[i + 2]),
      Math.max(off[i], off[i + 1], off[i + 2]),
    ];
    if (lo < 70 || hi > 150 || hi - lo > 20) continue;
    if (red >= 20) bright++;
    gain = Math.max(gain, red);
  }
  console.log(
    `graphics: a blast adds up to ${gain}/255 red to grey, 20 or more on ${bright} pixels`,
  );
  if (bright < 500) failures.push("graphics: an explosion does not light the arena about it");
  if (darker > 0) failures.push(`graphics: an explosion darkens ${darker} pixels`);
  if (!(await grab(page)).equals(lit)) failures.push("graphics: a paused flash changes");
  await gfx(page, { effects: false });
  if (!(await grab(page)).equals(off)) failures.push("graphics: a flash outlives its switch");
}

/** Preferences: Cancel leaves the switch, Ok stores it beside the others. */
async function checkSwitches(page: Page, base: string, failures: string[]): Promise<void> {
  await page.goto(`${base}/`);
  await page.waitForSelector(PREFERENCES, { timeout: 60_000 });
  const stored = (): Promise<string> =>
    page.evaluate(() => {
      const g = globalThis as unknown as {
        localStorage: { length: number; key(i: number): string; getItem(k: string): string };
      };
      const all: string[] = [];
      for (let i = 0; i < g.localStorage.length; i++) {
        all.push(g.localStorage.getItem(g.localStorage.key(i)));
      }
      return all.join("\n");
    });
  for (const [label, key] of [["Unit shadows", "shadows"]] as const) {
    for (const [button, written] of [
      ["Cancel", false],
      ["Ok", true],
    ] as const) {
      await page.click(PREFERENCES);
      await page.locator(".w9-window").getByText(label).click();
      await page.locator(".w9-window").getByRole("button", { name: button, exact: false }).click();
      await page.waitForSelector(".w9-window", { state: "detached", timeout: 5_000 });
      if ((await stored()).includes(`"${key}":false`) !== written) {
        failures.push(
          `graphics: ${button} after "${label}" ${written ? "does not store" : "stores"} it`,
        );
      }
    }
  }
  console.log("graphics: the switches store on Ok only");
}

export async function checkGraphics(
  browser: Browser,
  base: string,
  failures: string[],
): Promise<void> {
  const context = await newHarnessContext(browser, { width: WIDTH, height: HEIGHT });
  const page = await context.newPage();
  page.on("pageerror", (e) => failures.push(`graphics: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") failures.push(`graphics: console: ${m.text()}`);
  });
  await page.goto(`${base}/?play=1&debug&map=venice-beach&seed=7&opponent=idle&cam=orbit&bloom=0`, {
    waitUntil: "networkidle",
  });
  await waitForHooks(page, ["metropolisSim", "metropolisGfx"]);
  await page.evaluate(() => {
    const g = globalThis as unknown as Hooks;
    g.metropolisPause(true);
    g.metropolisSnap();
    // From the side the light comes toward: the shadow falls to the camera.
    const { avatarId, ent } = g.metropolisSim;
    const id = avatarId[0];
    const [x, y, z] = [ent.posX[id], ent.height[id], ent.posY[id]];
    g.metropolisSetCamera(x - 4, y + 6, z - 2, x, y, z);
  });
  await gfx(page, { shadows: false });
  const off = await grab(page);
  await gfx(page, { shadows: true });
  const on = await grab(page);
  compareShadow(off, on, failures);
  await checkEffectLight(page, on, failures);
  await checkSwitches(page, base, failures);
  await context.close();
}
