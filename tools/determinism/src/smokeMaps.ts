// The smoke test's checks of docs/specs/lazy-maps.md on the BUILT client: an
// arena's map data is requested when it is needed and not before, an online
// match asks for all of it first, and a load that fails says so instead of
// starting anything. Run by clientSmoke.ts.
//
// Its pages are not watched for console errors: several of them fail a request
// on purpose. The service worker is blocked so every request is the page's own.

import type { Browser, BrowserContext, Page } from "playwright-core";

/** START on the offline main group (frontendData: main_offline, panel 11). */
const START = 'button[data-fe="main_offline:11"]';
/** HOST GAME on the same group (frontend_panel_host). */
const HOST_GAME = 'button[data-fe="main_offline:3"]';
const ARENAS = [
  "urban-jungle",
  "proving-ground",
  "la-cantina",
  "bug-hunt",
  "hollywood-keys",
  "venice-beach",
] as const;
/** An arena's map data in the build: /assets/<arena>-<hash>.json. */
const MAP_FILE = /\/assets\/([a-z-]+)-[A-Za-z0-9_-]{8}\.json$/;
const FAILED_EN = "The arena could not be loaded. Check your connection and try again.";
const FAILED_DE =
  "Die Arena konnte nicht geladen werden. Prüfe deine Verbindung und versuche es erneut.";

interface PageElement {
  readonly textContent: string | null;
}
interface PageGlobals {
  readonly document: { querySelector(selector: string): PageElement | null };
}

/**
 * What a page asked for, in order: an arena's name, or "relay" for a request to
 * the relay or the lobby service. The HOST dialog's capacity question
 * (/api/budget) is asked when the dialog opens, before any match is: not one.
 */
function track(page: Page): string[] {
  const asked: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    const m = MAP_FILE.exec(path);
    if (m) asked.push(m[1]);
    else if (/^\/(room|lobby|api)\//.test(path) && path !== "/api/budget") asked.push("relay");
  });
  page.on("websocket", () => asked.push("relay"));
  return asked;
}

/** Makes the page's requests for `arena`'s map data fail until the returned function is called. */
async function block(page: Page, arena: string): Promise<() => Promise<void>> {
  const pattern = `**/assets/${arena}-*.json`;
  await page.route(pattern, (route) => route.abort());
  return async () => await page.unroute(pattern);
}

/** Waits until the sim has advanced `ticks` past where it is now. */
async function ticking(page: Page, ticks: number): Promise<void> {
  await page.waitForSelector(".mhud", { timeout: 90_000 });
  const tickOf = (): number => {
    const g = globalThis as unknown as PageGlobals;
    const m = /tick (\d+)/.exec(g.document.querySelector(".hud")?.textContent ?? "");
    return m ? Number(m[1]) : -1;
  };
  const first = await page.evaluate(tickOf);
  await page.waitForFunction(
    (min: number) => {
      const g = globalThis as unknown as PageGlobals;
      const m = /tick (\d+)/.exec(g.document.querySelector(".hud")?.textContent ?? "");
      return m !== null && Number(m[1]) >= min;
    },
    Math.max(first, 0) + ticks,
    { timeout: 120_000 },
  );
}

/** The menu, past its intro, ready for a press. */
async function menuReady(page: Page): Promise<void> {
  await page.waitForSelector(START, { timeout: 60_000 });
  await page.waitForSelector('[data-fe="intro"]', { state: "detached", timeout: 30_000 });
}

async function press(page: Page, selector: string): Promise<void> {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`${selector} has no layout box`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
}

const same = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((v, i) => v === b[i]);

export async function checkLazyMaps(
  browser: Browser,
  base: string,
  failures: string[],
): Promise<void> {
  const context: BrowserContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    serviceWorkers: "block",
  });
  const open = async (): Promise<{ page: Page; asked: string[] }> => {
    const page = await context.newPage();
    // An arena whose mesh did not load runs on the greybox terrain and warns.
    page.on("console", (m) => {
      if (m.text().includes("[meshMap]")) failures.push(`maps: ${m.text()}`);
    });
    return { page, asked: track(page) };
  };
  try {
    // AC-09: the bare URL asks for the boot arena's data and no other.
    {
      const { page, asked } = await open();
      await page.goto(`${base}/`);
      await menuReady(page);
      if (!same(asked, ["urban-jungle"])) {
        failures.push(`maps: the bare URL asked for [${asked.join(", ")}]`);
      } else console.log("maps: the menu asked for Urban Jungle only");
      await page.close();
    }

    // AC-10: a deep link into each arena asks for that arena only, and plays.
    for (const arena of ARENAS) {
      const { page, asked } = await open();
      await page.goto(`${base}/?play=1&map=${arena}`);
      await ticking(page, 5);
      if (!same(asked, [arena])) {
        failures.push(`maps: ?play=1&map=${arena} asked for [${asked.join(", ")}]`);
      }
      await page.close();
    }
    console.log("maps: each arena's deep link asked for its own data and ran");

    // AC-11, AC-13: a solo START on an arena the client does not hold. The menu
    // is opened on La Cantina; its START is on Urban Jungle (the default pick).
    {
      const { page, asked } = await open();
      const unblock = await block(page, "urban-jungle");
      await page.goto(`${base}/?map=la-cantina&lang=de`);
      await menuReady(page);
      if (!same(asked, ["la-cantina"])) {
        failures.push(`maps: the menu on La Cantina asked for [${asked.join(", ")}]`);
      }
      await press(page, START);
      const said = await page
        .waitForSelector(".w9-box-text", { timeout: 60_000 })
        .then((el) => el.textContent())
        .catch(() => null);
      if (said !== FAILED_DE) failures.push(`maps: a failed START says "${said}"`);
      if (/[?&](warden|play)=/.test(page.url())) failures.push("maps: a failed START started");
      const failedAsks = asked.filter((a) => a === "urban-jungle").length;
      // OK closes the box; the menu answers again, and START asks again.
      await unblock();
      await page.locator(".w9-btn", { hasText: "OK" }).first().click();
      await page.waitForSelector(".w9-box-text", { state: "detached", timeout: 10_000 });
      await press(page, START);
      await page.click('[data-fe="loading:go"]:not(:disabled)', { timeout: 30_000 });
      await page.waitForURL(/[?&]warden=\d+/, { timeout: 60_000 });
      await ticking(page, 5);
      if (!/[?&]map=urban-jungle(&|$)/.test(page.url())) {
        failures.push(`maps: the START on Urban Jungle runs ${page.url()}`);
      }
      const asks = asked.filter((a) => a === "urban-jungle").length;
      if (failedAsks < 1 || asks <= failedAsks) {
        failures.push(`maps: START asked for Urban Jungle ${failedAsks} then ${asks} times`);
      } else console.log("maps: a failed START stays in the menu, the next one loads and runs");
      await page.close();
    }

    // AC-15: the boot arena cannot be loaded.
    for (const [lang, text] of [
      ["en", FAILED_EN],
      ["de", FAILED_DE],
    ] as const) {
      const { page } = await open();
      await block(page, "la-cantina");
      await page.goto(`${base}/?play=1&map=la-cantina&lang=${lang}`);
      const said = await page
        .waitForSelector(".boot-failure", { timeout: 30_000 })
        .then((el) => el.textContent())
        .catch(() => null);
      if (said !== text) failures.push(`maps: a failed boot (${lang}) says "${said}"`);
      await page.close();
    }
    console.log("maps: a boot arena that cannot be loaded says so");

    // AC-12: an online URL asks for every arena before it asks the relay or lobby.
    for (const mode of ["online", "p2p"] as const) {
      const { page, asked } = await open();
      await page.goto(`${base}/?${mode}=SMOKE`);
      const deadline = Date.now() + 60_000;
      while (!asked.includes("relay") && Date.now() < deadline) await page.waitForTimeout(200);
      const at = asked.indexOf("relay");
      const before = at < 0 ? [] : asked.slice(0, at).sort();
      if (at < 0) failures.push(`maps: ?${mode}= never asked the relay or lobby`);
      else if (!same(before, [...ARENAS].sort())) {
        failures.push(`maps: ?${mode}= asked [${asked.join(", ")}]`);
      }
      await page.close();
    }
    console.log("maps: an online URL asks for all six arenas before it connects");

    // AC-14: one arena cannot be loaded — no connection, and the reason.
    for (const mode of ["online", "p2p"] as const) {
      const { page, asked } = await open();
      await block(page, "venice-beach");
      await page.goto(`${base}/?${mode}=SMOKE&lang=de`);
      const said = await page
        .waitForSelector(".lobby-card", { state: "visible", timeout: 60_000 })
        .then((el) => el.textContent())
        .catch(() => null);
      await page.waitForTimeout(1500);
      if (said !== FAILED_DE) failures.push(`maps: ?${mode}= with an arena missing says "${said}"`);
      if (asked.includes("relay")) failures.push(`maps: ?${mode}= connected with an arena missing`);
      await page.close();
    }
    console.log("maps: an online URL with an arena missing does not connect and says why");

    // AC-14, the boot arena itself missing on an online URL: the same card.
    for (const mode of ["online", "p2p"] as const) {
      const { page, asked } = await open();
      await block(page, "urban-jungle");
      await page.goto(`${base}/?${mode}=SMOKE&lang=de`);
      const said = await page
        .waitForSelector("#lobby .lobby-card", { state: "visible", timeout: 60_000 })
        .then((el) => el.textContent())
        .catch(() => null);
      await page.waitForTimeout(1500);
      if (said !== FAILED_DE)
        failures.push(`maps: ?${mode}= without its boot arena says "${said}"`);
      if (asked.includes("relay"))
        failures.push(`maps: ?${mode}= connected without its boot arena`);
      await page.close();
    }
    console.log("maps: an online URL whose boot arena is missing says so on the same card");

    // AC-12, AC-14 from the menu: HOST GAME, by room code (the relay) and by
    // lobby (peer-to-peer). The dialog's first button is HOST, its third field
    // the status line.
    for (const kind of ["room", "lobby"] as const) {
      const { page, asked } = await open();
      const unblock = await block(page, "venice-beach");
      await page.goto(`${base}/?lang=de`);
      await menuReady(page);
      await press(page, HOST_GAME);
      await page.waitForSelector(".w9-btn", { timeout: 10_000 });
      if (kind === "room") {
        await page.locator(".w9-combo-drop").first().click();
        await page.locator(".w9-item").nth(1).dispatchEvent("pointerdown");
      }
      const status = page.locator(".w9-edit").nth(2);
      const statusText = async (): Promise<string> =>
        await status.evaluate((el) => (el as unknown as { value: string }).value);
      // One arena missing: no request to the relay or lobby, and the reason.
      await page.locator(".w9-btn").first().click();
      const deadline = Date.now() + 30_000;
      while ((await statusText()) !== FAILED_DE && Date.now() < deadline) {
        await page.waitForTimeout(200);
      }
      const said = await statusText();
      if (said !== FAILED_DE)
        failures.push(`maps: HOST (${kind}) with an arena missing says "${said}"`);
      if (asked.includes("relay"))
        failures.push(`maps: HOST (${kind}) connected with an arena missing`);
      const held = [...new Set(asked)].sort();
      if (!same(held, [...ARENAS].sort())) {
        failures.push(`maps: HOST (${kind}) asked for [${asked.join(", ")}]`);
      }
      // Again: only the missing arena is asked for, then the relay or lobby.
      await unblock();
      const from = asked.length;
      await page.locator(".w9-btn").first().click();
      const until = Date.now() + 30_000;
      while (!asked.includes("relay") && Date.now() < until) await page.waitForTimeout(200);
      const again = asked.slice(from);
      if (!same(again.slice(0, 2), ["venice-beach", "relay"])) {
        failures.push(`maps: HOST (${kind}) again asked for [${again.join(", ")}]`);
      }
      await page.close();
    }
    console.log("maps: HOST from the menu loads every arena first, and says when one is missing");
  } finally {
    await context.close();
  }
}
