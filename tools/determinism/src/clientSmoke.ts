// Browser smoke test of the BUILT client: the production bundle, served by
// `vite preview`, in headless Chromium (WebGL2 over SwiftShader).
//
//   bun run build && bun run smoke
//
// It checks what no unit test can: that the bundle a player downloads boots.
//   1. the bare URL shows the original's front end (the menu),
//   2. START loads a solo match: the deep link is pushed, the HUD is up and the
//      sim ticks,
//   3. Escape opens the in-game menu,
//   4. `?lang=de` shows the front end in German,
//   5. the service worker installs,
//   6. an arena's map data is loaded when it is needed (smokeMaps.ts),
//   7. the front end fits a portrait screen (smokeLayout.ts), and two of them
//      start a match from the Multiplayer tab (smokeOnline.ts),
//   8. a reload rejoins a relay match (smokeRejoin.ts),
//   9. the units throw shadows on the arena, and their switch stores (smokeGraphics.ts),
// and that none of it logs a console error, throws, requests a missing file or
// violates the build's Content-Security-Policy.
//
// Set SMOKE_SHOTS=<dir> to keep a screenshot of the menu and of the match.

import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import {
  CLIENT_DIR,
  launchBrowser,
  newHarnessContext,
  startPreviewServer,
  webglRenderer,
} from "./browserLaunch";
import { checkGraphics } from "./smokeGraphics";
import { checkPortraitLayout } from "./smokeLayout";
import { checkLazyMaps } from "./smokeMaps";
import { checkOnlineTab } from "./smokeOnline";
import { checkRejoin } from "./smokeRejoin";

const PORT = Number(process.env.SMOKE_PORT ?? 4173);
/** START on the offline main group (frontendData: main_offline, panel 11). */
const START = 'button[data-fe="main_offline:11"]';
/** Ticks the match must advance before it counts as running (30 Hz sim). */
const MIN_TICKS = 30;

// DOM types are not in this package's lib; the page globals are typed locally.
interface PageElement {
  readonly textContent: string | null;
  closest(selector: string): PageElement | null;
}
interface PageGlobals {
  readonly document: {
    readonly activeElement: PageElement | null;
    querySelector(selector: string): PageElement | null;
    addEventListener(type: string, listener: (e: Record<string, unknown>) => void): void;
  };
  readonly navigator: { readonly serviceWorker?: { readonly ready: Promise<unknown> } };
  smokeCspViolation?: (line: string) => void;
}

if (!existsSync(join(CLIENT_DIR, "dist", "index.html"))) {
  console.error("smoke: packages/client/dist is missing — run `bun run build` first");
  process.exit(1);
}

const failures: string[] = [];

/** Everything a healthy page never does, collected as it happens. */
async function watch(page: Page): Promise<void> {
  page.on("pageerror", (e) => failures.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") failures.push(`console: ${m.text()} (${m.location().url})`);
    // The arena's mesh did not load and the greybox terrain stands in: a match
    // still runs, so nothing else here would notice (render/meshMap.ts).
    if (m.text().includes("[meshMap]")) failures.push(`console: ${m.text()}`);
  });
  page.on("requestfailed", (r) => {
    // Chromium aborts its own media requests to re-ask for byte ranges.
    const aborted = r.failure()?.errorText === "net::ERR_ABORTED";
    if (!aborted) failures.push(`request failed: ${r.url()} (${r.failure()?.errorText})`);
  });
  page.on("response", (r) => {
    if (r.status() >= 400) failures.push(`HTTP ${r.status()}: ${r.url()}`);
  });
  // A CSP violation is a console error too, but report-only policies and
  // blocked workers are not always; the DOM event catches every one.
  await page.exposeFunction("smokeCspViolation", (line: string) => {
    failures.push(`CSP violation: ${line}`);
  });
  await page.addInitScript(() => {
    const g = globalThis as unknown as PageGlobals;
    g.document.addEventListener("securitypolicyviolation", (e) => {
      g.smokeCspViolation?.(`${String(e.violatedDirective)} blocked ${String(e.blockedURI)}`);
    });
  });
}

/** The sim tick the debug text HUD shows ("tick 193  fps …"), or -1. */
async function hudTick(page: Page): Promise<number> {
  return await page.evaluate(() => {
    const g = globalThis as unknown as PageGlobals;
    const text = g.document.querySelector(".hud")?.textContent ?? "";
    const m = /tick (\d+)/.exec(text);
    return m ? Number(m[1]) : -1;
  });
}

async function shot(page: Page, name: string): Promise<void> {
  const dir = process.env.SMOKE_SHOTS;
  if (dir) await page.screenshot({ path: join(dir, `${name}.png`) });
}

const server = await startPreviewServer(PORT);
const browser = await launchBrowser();
try {
  const context = await newHarnessContext(browser);
  const page = await context.newPage();
  await watch(page);

  // 1. Bare URL: the front end.
  await page.goto(`${server.base}/`);
  // The policy must be in force, or "no CSP violation" below proves nothing.
  const csp = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute("content", { timeout: 10_000 })
    .catch(() => null);
  if (!csp?.includes("script-src 'self'")) failures.push("index.html carries no CSP");
  const gl = await webglRenderer(page);
  if (gl === null) failures.push("no WebGL2 context — nothing can render");
  await page.waitForSelector(START, { timeout: 60_000 });
  // The boot's intro lies over the front end and takes the first press: wait
  // it out. A slow machine may only get here after it has gone, so that it
  // played is read from the mark it leaves, not from catching it on screen.
  await page.waitForSelector('[data-fe="intro"]', { state: "detached", timeout: 30_000 });
  const seen = await page.evaluate(() => {
    const g = globalThis as unknown as { sessionStorage: { getItem(k: string): string | null } };
    return g.sessionStorage.getItem("metropolis.intro.seen");
  });
  if (seen !== "1") failures.push("menu: no intro at boot");
  // Six main buttons and START (ui.md "Platform exceptions on the screen").
  const buttons = await page.locator(".fe-btn").count();
  console.log(`menu: front end up with ${buttons} buttons (WebGL2: ${gl})`);
  if (buttons < 7) failures.push(`menu: only ${buttons} front-end buttons`);
  await shot(page, "smoke-menu");

  // 2. START: a real mouse press on the button's centre.
  const box = await page.locator(START).boundingBox();
  if (!box) throw new Error("START has no layout box");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  // The loading screen shows player 1's keys and waits for CONTINUE.
  await page.waitForSelector('[data-fe="loading:go"]:not(:disabled)', { timeout: 30_000 });
  const keyW = await page.locator('[data-fe="loading:keys"] .kl-key', { hasText: "W" }).count();
  if (keyW < 1) failures.push("loading: no key legend");
  await shot(page, "smoke-loading");
  await page.click('[data-fe="loading:go"]');
  await page.waitForURL(/[?&]warden=\d+/, { timeout: 60_000 });
  await page.waitForSelector(".mhud", { timeout: 60_000 });
  const first = await hudTick(page);
  await page.waitForFunction(
    (min: number) => {
      const g = globalThis as unknown as PageGlobals;
      const m = /tick (\d+)/.exec(g.document.querySelector(".hud")?.textContent ?? "");
      return m !== null && Number(m[1]) >= min;
    },
    Math.max(first, 0) + MIN_TICKS,
    { timeout: 120_000 },
  );
  console.log(`match: ${page.url()} — HUD up, sim at tick ${await hudTick(page)}`);
  await shot(page, "smoke-match");

  // 2b. No on-screen controls on a desktop (input.spec.md §5a).
  if ((await page.locator(".tc").count()) !== 0) {
    failures.push("match: the on-screen controls are built on a desktop");
  }

  // 3. The in-game menu (the one Preact island over a match, ui.md §1).
  await page.keyboard.press("Escape");
  const inGame = await page.waitForSelector(".ig-host", { timeout: 10_000 }).catch(() => null);
  if (!inGame) failures.push("match: Escape does not open the in-game menu");
  else console.log("match: in-game menu opens");

  // 3a. The service worker (production builds only): offline solo depends on it.
  const sw = await page.evaluate(async () => {
    const g = globalThis as unknown as PageGlobals;
    const ready = g.navigator.serviceWorker?.ready;
    if (!ready) return false;
    const timeout = new Promise<false>((resolve) => setTimeout(() => resolve(false), 20_000));
    return await Promise.race([ready.then(() => true as const), timeout]);
  });
  if (!sw) failures.push("service worker did not become ready");
  else console.log("service worker: ready");
  // Every page here renders in software: a match left running behind the next
  // checks takes the processor they need.
  await page.close();

  // 3b. `?touch=1`: the on-screen controls are up over a live match, a tap on
  // their Menu opens the in-game menu and takes them down.
  const touch = await context.newPage();
  await watch(touch);
  await touch.goto(`${server.base}/?touch=1`);
  await touch.waitForSelector(START, { timeout: 60_000 });
  const shown = (): Promise<boolean> =>
    touch.locator(".tc").evaluate((el) => !(el as unknown as { hidden: boolean }).hidden);
  if (await shown()) failures.push("touch: the controls are up over the menu");
  await touch.click(START);
  await touch.waitForSelector('[data-fe="loading:go"]:not(:disabled)', { timeout: 60_000 });
  await touch.click('[data-fe="loading:go"]');
  await touch.waitForSelector(".mhud", { timeout: 60_000 });
  await touch.waitForSelector('.tc [data-touch="gun"]', { state: "visible", timeout: 60_000 });
  await touch.locator('[data-touch="menu"]').dispatchEvent("pointerdown");
  const viaTouch = await touch.waitForSelector(".ig-host", { timeout: 60_000 }).catch(() => null);
  if (!viaTouch) failures.push("touch: Menu does not open the in-game menu");
  else if (await shown()) failures.push("touch: the controls stay up under the in-game menu");
  else console.log("touch: controls up in a match, Menu opens the in-game menu");
  await touch.close();

  // 4. German: `?lang=de` renders the front end in the other language.
  const german = await context.newPage();
  await watch(german);
  await german.goto(`${server.base}/?lang=de`);
  await german.waitForSelector(START, { timeout: 60_000 });
  const loadGame = await german.locator('button[data-fe="main_offline:1"]').textContent();
  if (loadGame !== "SPIEL LADEN") failures.push(`german: LOAD GAME reads "${loadGame}"`);
  else console.log("german: the front end is German");
  await german.close();

  // 4b. A dialog takes the keyboard as a Windows dialog does (ui.md §4): the
  // focus on opening, Tab among its own controls, Escape for Cancel, and the
  // focus back where it was.
  const keys = await context.newPage();
  await watch(keys);
  await keys.goto(`${server.base}/`);
  await keys.waitForSelector(START, { timeout: 60_000 });
  const inDialog = (): Promise<boolean> =>
    keys.evaluate(() => {
      const d = (globalThis as unknown as PageGlobals).document;
      return d.activeElement?.closest(".w9-window") != null;
    });
  for (const [name, panel] of [
    ["PREFERENCES", 5],
    ["LOAD GAME", 1],
  ] as const) {
    const opener = `button[data-fe="main_offline:${panel}"]`;
    await keys.click(opener);
    await keys.waitForSelector(".w9-window", { timeout: 10_000 });
    if (!(await inDialog())) failures.push(`dialogs: ${name} opens without the focus`);
    await keys.mouse.click(5, 5); // the layer under the dialog
    for (let i = 0; i < 12; i++) await keys.keyboard.press("Tab");
    if (!(await inDialog())) failures.push(`dialogs: Tab leaves ${name}`);
    await keys.keyboard.press("Escape");
    const closed = await keys
      .waitForSelector(".w9-window", { state: "detached", timeout: 5_000 })
      .then(() => true)
      .catch(() => false);
    if (!closed) failures.push(`dialogs: Escape does not close ${name}`);
    const back = await keys.evaluate((sel) => {
      const d = (globalThis as unknown as PageGlobals).document;
      return d.activeElement === d.querySelector(sel);
    }, opener);
    if (closed && !back) failures.push(`dialogs: closing ${name} does not return the focus`);
  }
  console.log("dialogs: focus, Tab and Escape checked");

  // 4c. The tabs (menu-mode-tabs.md): Multiplayer swaps START and the Sky
  // Captain for the online panel, typing a name frees "create", and Single
  // Player brings the solo screen back.
  await keys.click('button[data-fe="tab:online"]');
  const multi = await keys
    .waitForSelector('[data-fe="online"]', { timeout: 5_000 })
    .then(() => true)
    .catch(() => false);
  if (!multi) failures.push("tabs: Multiplayer does not show the online panel");
  else {
    if ((await keys.locator(START).count()) > 0) failures.push("tabs: START on Multiplayer");
    await keys.fill('[data-fe="online:name"]', "Smoke");
    if (await keys.locator('[data-fe="online:create"]').isDisabled()) {
      failures.push("tabs: a name does not free the create button");
    }
    await keys.click('button[data-fe="tab:solo"]');
    const solo = await keys
      .waitForSelector(START, { timeout: 5_000 })
      .then(() => true)
      .catch(() => false);
    if (!solo) failures.push("tabs: Single Player does not bring START back");
    else console.log("tabs: Multiplayer and back");
  }
  await keys.close();

  // 6. The arenas' map data is loaded on demand (docs/specs/lazy-maps.md).
  await checkLazyMaps(browser, server.base, failures);

  // 7. The portrait page fits, whichever tab (docs/specs/menu-mode-tabs.md).
  await checkPortraitLayout(browser, server.base, failures);

  // 7b. Two menus meet in the Multiplayer tab (the same spec).
  await checkOnlineTab(browser, server.base, failures);

  // 8. A reload rejoins a relay match (docs/specs/online-rejoin.md).
  await checkRejoin(browser, server.base, failures);

  // 9. The units' shadows on real pixels (docs/specs/unit-shadows.md).
  await checkGraphics(browser, server.base, failures);
} catch (err) {
  failures.push(String(err));
} finally {
  await browser.close();
  await server.stop();
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("smoke test passed");
