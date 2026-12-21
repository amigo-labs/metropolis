// The smoke test's check of docs/specs/menu-mode-tabs.md AC-15 on the BUILT
// client: on a portrait screen the main page fits without scrolling, with
// either tab selected and with the online panel busy as a host, in both
// languages. The lobby service is played by the test: it only has to say that
// the lobby is open. Run by clientSmoke.ts.
//
// SMOKE_SHOTS=<dir> keeps a screenshot of each.

import { join } from "node:path";
import type { Browser, Page } from "playwright-core";

const SIZES = [
  [412, 820],
  [390, 664],
  [375, 550],
  [320, 480],
] as const;

interface Box {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
  readonly width: number;
}
interface Element {
  readonly className: string;
  readonly textContent: string | null;
  readonly scrollHeight: number;
  readonly clientHeight: number;
  getBoundingClientRect(): Box;
}
interface Globals {
  readonly innerWidth: number;
  readonly innerHeight: number;
  readonly document: { querySelectorAll(selector: string): Iterable<Element> };
}

/** What does not fit: a page or panel that scrolls, a control off the screen. */
function misfits(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const g = globalThis as unknown as Globals;
    const out: string[] = [];
    for (const el of g.document.querySelectorAll(".fe-screen, .fe-screen .fp")) {
      if (el.scrollHeight > el.clientHeight + 1) {
        out.push(`.${el.className} holds ${el.scrollHeight} in ${el.clientHeight}`);
      }
    }
    for (const el of g.document.querySelectorAll(".fe-screen button, .fe-screen input")) {
      const b = el.getBoundingClientRect();
      if (b.width === 0) continue;
      if (b.top < -1 || b.left < -1 || b.bottom > g.innerHeight + 1 || b.right > g.innerWidth + 1) {
        out.push(`"${el.textContent}" lies off the screen`);
      }
    }
    return out;
  });
}

export async function checkPortraitLayout(
  browser: Browser,
  base: string,
  failures: string[],
): Promise<void> {
  const context = await browser.newContext({
    viewport: { width: SIZES[0][0], height: SIZES[0][1] },
    serviceWorkers: "block",
  });
  const before = failures.length;
  try {
    for (const lang of ["en", "de"]) {
      const page = await context.newPage();
      await page.route("**/api/budget", (route) => route.fulfill({ json: { available: true } }));
      await page.routeWebSocket("**/lobby/*", (ws) => {
        ws.onMessage(() => ws.send(JSON.stringify({ t: "created", lobbyId: "SMOKE" })));
      });
      const measure = async (state: string): Promise<void> => {
        for (const [width, height] of SIZES) {
          await page.setViewportSize({ width, height });
          // The page is laid out anew some frames after a resize, and a loaded
          // machine takes its time with those: what stays wrong is a misfit.
          const deadline = Date.now() + 15_000;
          let wrong: string[];
          do {
            await page.waitForTimeout(300);
            wrong = await misfits(page);
          } while (wrong.length > 0 && Date.now() < deadline);
          const where = `${state} ${lang} ${width}x${height}`;
          for (const m of wrong) failures.push(`layout: ${where}: ${m}`);
          const dir = process.env.SMOKE_SHOTS;
          const name = `layout-${where.replaceAll(" ", "-")}.png`;
          if (dir) await page.screenshot({ path: join(dir, name) });
        }
      };
      await page.goto(`${base}/?lang=${lang}`);
      await page.waitForSelector('button[data-fe="main_offline:11"]', { timeout: 60_000 });
      await page.waitForSelector('[data-fe="intro"]', { state: "detached", timeout: 30_000 });
      await measure("solo");
      await page.click('button[data-fe="tab:online"]');
      await page.waitForSelector('[data-fe="online"]', { timeout: 10_000 });
      await measure("online");
      await page.fill('[data-fe="online:name"]', "WWWWWWWWWWWWWWW");
      await page.click('[data-fe="online:create"]');
      await page.waitForSelector('[data-fe="online:cancel"]', { timeout: 60_000 });
      await measure("host");
      await page.close();
    }
  } finally {
    await context.close();
  }
  if (failures.length === before) {
    console.log("layout: both tabs, idle and hosting, fit every portrait size in both languages");
  }
}
