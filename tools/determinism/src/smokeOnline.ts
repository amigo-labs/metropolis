// The smoke test's check of docs/specs/menu-mode-tabs.md on the BUILT client:
// two menus meet in the Multiplayer tab, over the real LobbyLogic and a real
// WebRTC connection between them, up to the loading screen's READY. What the
// unit tests leave open is the wiring in menu/index.ts: the budget asked on
// every visit of the tab, the picks kept across it, the dimmed panels, and the
// host's arena and the other's name after the start. Run by clientSmoke.ts.

import { LobbyLogic, type LobbyResult } from "@metropolis/server/lobby";
import type { Browser, Page, WebSocketRoute } from "playwright-core";

/** What lobbyDo.ts does around LobbyLogic, without the alarms and the directory. */
class LobbyServer {
  private readonly logic = new LobbyLogic();
  private readonly sockets = new Map<string, WebSocketRoute>();
  private seq = 0;

  open(ws: WebSocketRoute): void {
    const id = `c${this.seq++}`;
    this.sockets.set(id, ws);
    ws.onMessage((data) => {
      this.send(this.logic.handleMessage(id, JSON.parse(String(data)), Date.now()));
    });
    ws.onClose(() => {
      this.sockets.delete(id);
      this.send(this.logic.handleDisconnect(id, Date.now()));
    });
    const code = new URL(ws.url()).pathname.split("/").at(-1) ?? "";
    this.send(this.logic.handleOpen(id, code, Date.now()));
  }

  private send(result: LobbyResult): void {
    for (const o of result.out) {
      const ws = this.sockets.get(o.connId);
      ws?.send(JSON.stringify(o.msg));
      if (o.close) {
        this.sockets.delete(o.connId);
        void ws?.close();
      }
    }
  }
}

const TAB_SOLO = 'button[data-fe="tab:solo"]';
const TAB_ONLINE = 'button[data-fe="tab:online"]';
const CREATE = '[data-fe="online:create"]';
/** The arenas by their rows: the host picks one the joiner has not. */
const HOST_PICK = "Hollywood Keys";

export async function checkOnlineTab(
  browser: Browser,
  base: string,
  failures: string[],
): Promise<void> {
  const context = await browser.newContext({
    viewport: { width: 960, height: 600 },
    serviceWorkers: "block",
  });
  const before = failures.length;
  const lobby = new LobbyServer();
  let budgetAsked = 0;
  let available = false;
  await context.route("**/api/budget", (route) => {
    budgetAsked++;
    return route.fulfill({ json: { available } });
  });
  await context.routeWebSocket("**/lobby/*", (ws) => lobby.open(ws));

  const menu = async (): Promise<Page> => {
    const page = await context.newPage();
    page.on("pageerror", (e) => failures.push(`online: ${e.message}`));
    await page.goto(`${base}/?lang=en`);
    await page.waitForSelector(TAB_ONLINE, { timeout: 60_000 });
    await page.waitForSelector('[data-fe="intro"]', { state: "detached", timeout: 30_000 });
    return page;
  };
  /** The picked arena and player 1's three weapons, as the page shows them. */
  const picks = async (page: Page): Promise<string> => {
    const arena = await page.locator('.fp-map[aria-pressed="true"] .fp-map-name').allTextContents();
    const weapons = await page.locator(".fp-weapon-name").allTextContents();
    return [...arena, ...weapons].join(", ");
  };

  try {
    const host = await menu();
    // AC-04: another arena and another gun than the defaults, across the tabs.
    const untouched = await picks(host);
    await host.locator(".fp-map", { hasText: HOST_PICK }).click();
    await host.locator(".fp-weapon").first().locator(".fp-step").last().click();
    const picked = await picks(host);
    if (
      !picked.startsWith(`${HOST_PICK}, `) ||
      picked.split(", ")[1] === untouched.split(", ")[1]
    ) {
      failures.push(`online: the picks did not change (${untouched} -> ${picked})`);
    }
    // AC-09: sold out on the first visit, open again on the second.
    await host.click(TAB_ONLINE);
    await host.fill('[data-fe="online:name"]', "HOSTESS");
    const enabled = async (): Promise<boolean> => host.locator(CREATE).isEnabled();
    await host.waitForSelector(`${CREATE}:disabled`, { timeout: 10_000 });
    const status = await host.textContent('[data-fe="online:status"]');
    if (status !== "Sold out for today (midnight UTC)") {
      failures.push(`online: a sold-out day reads "${status}"`);
    }
    if ((await picks(host)) !== picked) failures.push("online: Multiplayer changed the picks");
    await host.click(TAB_SOLO);
    if ((await picks(host)) !== picked) failures.push("online: Single Player changed the picks");
    available = true;
    await host.click(TAB_ONLINE);
    await host.waitForSelector(`${CREATE}:not(:disabled)`, { timeout: 10_000 }).catch(() => null);
    if (!(await enabled())) failures.push("online: create stays disabled on a day with capacity");
    if (budgetAsked !== 2) failures.push(`online: the budget was asked ${budgetAsked} times in 2`);

    // AC-10: busy, the arena list and the loadout are dimmed.
    await host.click(CREATE);
    await host.waitForSelector('[data-fe="online:cancel"]', { timeout: 60_000 });
    const opacity = await host.locator(".fp[inert]").evaluateAll((els) => {
      const g = globalThis as unknown as { getComputedStyle(el: unknown): { opacity: string } };
      return els.map((el) => Number(g.getComputedStyle(el).opacity));
    });
    if (opacity.length !== 2 || opacity.some((o) => o >= 1)) {
      failures.push(`online: busy, the picks are drawn at opacity [${opacity}]`);
    }

    // AC-11: the joiner's page has another arena picked; both load the host's.
    const code = (await host.textContent('[data-fe="online:own"]')) ?? "";
    const joiner = await menu();
    await joiner.click(TAB_ONLINE);
    await joiner.fill('[data-fe="online:name"]', "GUEST");
    await joiner.fill('[data-fe="online:code"]', code);
    await joiner.click('[data-fe="online:join"]');
    for (const [page, who, other] of [
      [host, "host", "GUEST"],
      [joiner, "joiner", "HOSTESS"],
    ] as const) {
      const go = page.locator('[data-fe="loading:go"]:not(:disabled)');
      if (
        !(await go.waitFor({ timeout: 60_000 }).then(
          () => true,
          () => false,
        ))
      ) {
        const at = await page.textContent('[data-fe="online:status"]').catch(() => "");
        failures.push(`online: the ${who} gets no READY ("${at}")`);
        continue;
      }
      const arena = await page.textContent(".sc-load-name");
      const peer = await page.textContent('[data-fe="loading:peer"]');
      const label = await go.textContent();
      if (arena !== HOST_PICK) failures.push(`online: the ${who} loads "${arena}"`);
      if (!peer?.includes(other)) failures.push(`online: the ${who} plays "${peer}"`);
      if (label !== "Ready") failures.push(`online: the ${who}'s button reads "${label}"`);
    }
  } finally {
    await context.close();
  }
  if (failures.length === before) {
    console.log("online: two menus meet over a code and load the host's arena");
  }
}
