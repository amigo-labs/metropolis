// The Multiplayer tab's online panel as a model (frontend/online.ts,
// docs/specs/menu-mode-tabs.md): what create, join, cancel and the lobby's
// phases do to it, with a lobby that is only its phase and its status.

import { beforeEach, describe, expect, test } from "bun:test";
import { setLocale } from "../src/i18n/locale";
import type { LobbyPhase } from "../src/menu/frontend/netLobby";
import {
  canCreate,
  canJoin,
  newOnlineState,
  OnlinePanel,
  pressEscape,
  pressTab,
  statusLine,
} from "../src/menu/frontend/online";
import type { MenuChoice } from "../src/menu/routing";

class FakeLobby {
  phase: LobbyPhase = "connecting";
  status = "Lobby ABCDE — connecting…";
  onChange: (() => void) | null = null;
  closed = false;
  close(): void {
    this.closed = true;
  }
  to(phase: LobbyPhase, status = this.status): void {
    this.phase = phase;
    this.status = status;
    this.onChange?.();
  }
}

function rig(name = "Ada") {
  const log = {
    connects: [] as { choice: MenuChoice; name: string }[],
    names: [] as string[],
    boots: [] as { code: string; role: string }[],
    started: [] as { choice: MenuChoice; lobby: FakeLobby }[],
    changes: 0,
    lobbies: [] as FakeLobby[],
  };
  const panel = new OnlinePanel<FakeLobby>(newOnlineState(name), {
    connect(choice, n) {
      log.connects.push({ choice, name: n });
      const l = new FakeLobby();
      log.lobbies.push(l);
      return l;
    },
    storeName: (n) => log.names.push(n),
    randomCode: () => "QWERT",
    bootstrap: (code, role) => log.boots.push({ code, role }),
    started: (choice, lobby) => log.started.push({ choice, lobby }),
    changed: () => log.changes++,
  });
  return { panel, log };
}

beforeEach(() => setLocale("en"));

describe("the online panel", () => {
  test("AC-05: without a name neither button works and the status line asks for one", () => {
    for (const name of ["", "   "]) {
      const s = newOnlineState(name);
      s.code = "ABCDE";
      expect(canCreate(s)).toBe(false);
      expect(canJoin(s)).toBe(false);
      expect(statusLine(s)).toBe("Enter your name first");
    }
    const { panel, log } = rig("  ");
    panel.create();
    panel.state.code = "ABCDE";
    panel.join();
    expect(log.connects).toHaveLength(0);
    // With a name, join still needs a code.
    const s = newOnlineState("Ada");
    expect(canCreate(s)).toBe(true);
    expect(canJoin(s)).toBe(false);
    s.code = "abcde";
    expect(canJoin(s)).toBe(true);
    expect(statusLine(s)).toBe("");
  });

  test("the name takes 15 characters and the code 5, upper-cased", () => {
    const { panel } = rig("");
    panel.setName("0123456789abcdefXYZ");
    expect(panel.state.name).toBe("0123456789abcde");
    panel.setCode("abcdefg");
    expect(panel.state.code).toBe("ABCDE");
  });

  test("AC-06: create stores the name, hosts a private lobby under a fresh code and shows it", () => {
    const { panel, log } = rig("  Ada ");
    panel.create();
    expect(log.names).toEqual(["Ada"]);
    expect(log.boots).toEqual([{ code: "QWERT", role: "host" }]);
    expect(log.connects).toEqual([{ choice: { mode: "p2p", code: "QWERT" }, name: "Ada" }]);
    expect(panel.state.own).toBe("QWERT");
    expect(panel.state.busy).toBe(true);
    expect(statusLine(panel.state)).toBe("Lobby ABCDE — connecting…");
    // Busy: a second create or a join opens nothing more.
    panel.create();
    panel.state.code = "ABCDE";
    panel.join();
    expect(log.connects).toHaveLength(1);
  });

  test("AC-07: join with a valid code stores the name and joins that lobby", () => {
    const { panel, log } = rig("Ada");
    panel.setCode(" abcd9");
    panel.setCode("abcd9");
    panel.join();
    expect(log.names).toEqual(["Ada"]);
    expect(log.boots).toEqual([{ code: "ABCD9", role: "join" }]);
    expect(log.connects).toEqual([{ choice: { mode: "p2p", code: "ABCD9" }, name: "Ada" }]);
    expect(panel.state.busy).toBe(true);
    expect(panel.state.own).toBe("");
  });

  test("AC-08: a code that is not valid opens no session and the status line asks for it", () => {
    const { panel, log } = rig("Ada");
    for (const code of ["ABC", "AB-DE", "ÄBCDE"]) {
      panel.state.code = code;
      panel.join();
      expect(log.connects).toHaveLength(0);
      expect(panel.state.busy).toBe(false);
      expect(statusLine(panel.state)).toBe("Enter the 5-character code");
    }
  });

  test("AC-09: sold out greys create and says so; join is not affected", () => {
    const { panel, log } = rig("Ada");
    panel.setSoldOut(true);
    expect(canCreate(panel.state)).toBe(false);
    expect(statusLine(panel.state)).toBe("Sold out for today (midnight UTC)");
    panel.create();
    expect(log.connects).toHaveLength(0);
    panel.setCode("ABCDE");
    expect(canJoin(panel.state)).toBe(true);
    panel.join();
    expect(log.connects).toHaveLength(1);
  });

  test("AC-10: the status line follows the lobby; linked reads Connecting to opponent", () => {
    const { panel, log } = rig("Ada");
    panel.create();
    const before = log.changes;
    log.lobbies[0].to("connecting", "Lobby open — waiting for an opponent…");
    expect(statusLine(panel.state)).toBe("Lobby open — waiting for an opponent…");
    expect(log.changes).toBeGreaterThan(before);
    log.lobbies[0].to("linked");
    expect(statusLine(panel.state)).toBe("Connecting to opponent…");
    expect(panel.state.busy).toBe(true);
  });

  test("AC-11: a started session is handed on, open, and the panel is idle again", () => {
    const { panel, log } = rig("Ada");
    panel.create();
    const l = log.lobbies[0];
    l.to("linked");
    l.to("started");
    expect(log.started).toEqual([{ choice: { mode: "p2p", code: "QWERT" }, lobby: l }]);
    expect(l.closed).toBe(false);
    expect(l.onChange).toBeNull();
    expect(panel.state.busy).toBe(false);
    expect(panel.state.own).toBe("");
  });

  test("AC-12: a failure or the other player leaving frees the panel and says what happened", () => {
    const { panel, log } = rig("Ada");
    panel.create();
    log.lobbies[0].to("failed", "Lobby QWERT: room is full");
    expect(panel.state.busy).toBe(false);
    expect(panel.state.own).toBe("");
    expect(statusLine(panel.state)).toBe("Lobby QWERT: room is full");
    expect(log.started).toHaveLength(0);
    // A new session can be opened, and its end is the peer leaving.
    panel.setCode("ABCDE");
    panel.join();
    expect(log.connects).toHaveLength(2);
    log.lobbies[1].to("gone");
    expect(panel.state.busy).toBe(false);
    expect(statusLine(panel.state)).toBe("The other player has dissconnected.");
    // The ended lobby's late news changes nothing.
    log.lobbies[0].to("started");
    expect(log.started).toHaveLength(0);
  });

  test("AC-13: cancel closes the session and leaves an idle panel with an empty status line", () => {
    const { panel, log } = rig("Ada");
    panel.create();
    const l = log.lobbies[0];
    l.to("linked");
    panel.cancel();
    expect(l.closed).toBe(true);
    expect(panel.state.busy).toBe(false);
    expect(panel.state.own).toBe("");
    expect(statusLine(panel.state)).toBe("");
    // A closed session never starts the match.
    l.to("started");
    expect(log.started).toHaveLength(0);
    // Cancel with nothing open is nothing.
    panel.cancel();
    expect(panel.state.busy).toBe(false);
  });

  test("AC-14: the panel's own lines are in the player's language", () => {
    setLocale("de");
    const s = newOnlineState("");
    expect(statusLine(s)).toBe("Gib zuerst deinen Namen ein");
    const { panel, log } = rig("Ada");
    panel.create();
    log.lobbies[0].to("linked");
    expect(statusLine(panel.state)).toBe("Verbinde mit dem Gegner…");
  });

  test("AC-04: a tab press selects the tab while the page is free, and does nothing otherwise", () => {
    const { panel } = rig("Ada");
    expect(pressTab("solo", "online", true, panel)).toBe("online");
    expect(pressTab("online", "solo", true, panel)).toBe("solo");
    expect(pressTab("solo", "online", false, panel)).toBe("solo");
    expect(pressTab("online", "solo", false, panel)).toBe("online");
  });

  test("AC-13: Single Player and Escape close a busy session, but not from under a dialog", () => {
    const { panel, log } = rig("Ada");
    panel.create();
    // The page is not free (a dialog is up): neither does anything.
    expect(pressTab("online", "solo", false, panel)).toBe("online");
    expect(pressEscape("online", false, panel)).toBe(false);
    expect(panel.state.busy).toBe(true);
    expect(log.lobbies[0].closed).toBe(false);
    // Free: Escape closes the session and stays on the tab.
    expect(pressEscape("online", true, panel)).toBe(true);
    expect(log.lobbies[0].closed).toBe(true);
    expect(panel.state.busy).toBe(false);
    // Escape with nothing busy is nothing.
    expect(pressEscape("online", true, panel)).toBe(false);
    // Free: the Single Player tab closes the session and is selected.
    panel.create();
    expect(pressTab("online", "solo", true, panel)).toBe("solo");
    expect(log.lobbies[1].closed).toBe(true);
    expect(panel.state.busy).toBe(false);
    expect(statusLine(panel.state)).toBe("");
    // Pressing the selected Multiplayer tab keeps a busy session.
    panel.create();
    expect(pressTab("online", "online", true, panel)).toBe("online");
    expect(panel.state.busy).toBe(true);
  });
});
