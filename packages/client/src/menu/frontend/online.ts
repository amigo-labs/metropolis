// The Multiplayer tab's online panel (docs/specs/menu-mode-tabs.md, ui.md §3):
// what the ONLINE dialog of 2026-12-10 held, as a model the page draws. A
// player gives a name, then either makes a game -- which shows a 5-character
// lobby code to pass on, and waits -- or types the code of somebody else's.
// Both open the lobby the server brokers (WebRTC, hosting.spec.md §5), private
// and without a password: the code is the invitation.
//
// Pure of the DOM and of the network: the session is whatever `connect` hands
// back, followed by its phase. index.ts owns the instance and redraws on
// `changed`; Panels.tsx draws `state`.

import { t } from "../../i18n/locale";
import { type MenuChoice, normalizeRoomCode } from "../routing";
import { type LobbyPhase, NAME_LIMIT } from "./netLobby";

/** The main screen's two tabs. */
export type MenuTab = "solo" | "online";

/** A lobby code's length (routing.ts `normalizeRoomCode`). */
export const CODE_LENGTH = 5;

export interface OnlineState {
  /** The Player Name field. */
  name: string;
  /** The code typed to join with, upper-cased. */
  code: string;
  /** The code of the game this side made, while its session exists. */
  own: string;
  /** What the session last said, or why a press did nothing. */
  status: string;
  /** A session exists (the spec's "busy"). */
  busy: boolean;
  /** hosting.spec.md §6: no capacity left today, no new game. */
  soldOut: boolean;
}

export function newOnlineState(name: string): OnlineState {
  return { name, code: "", own: "", status: "", busy: false, soldOut: false };
}

const named = (s: OnlineState): boolean => s.name.trim() !== "";

/** The create button works: a name, no session, capacity left. */
export function canCreate(s: OnlineState): boolean {
  return named(s) && !s.busy && !s.soldOut;
}

/** The join button works: a name, something typed, no session. */
export function canJoin(s: OnlineState): boolean {
  return named(s) && !s.busy && s.code.trim() !== "";
}

/** The status line: the session's word, else what the panel is missing. */
export function statusLine(s: OnlineState): string {
  if (s.busy || s.status !== "") return s.status;
  if (!named(s)) return t("net.enterName");
  return s.soldOut ? t("net.soldOut") : "";
}

/** What the panel needs of a session: its phase, its word, and an end. */
export interface OnlineLobby {
  readonly phase: LobbyPhase;
  readonly status: string;
  onChange: (() => void) | null;
  close(): void;
}

export interface OnlineDeps<L extends OnlineLobby> {
  /** Opens the session; the lobby reports its progress. */
  connect(choice: MenuChoice, name: string): L;
  storeName(name: string): void;
  randomCode(): string;
  /** Which side of the lobby `code` this client is (p2pSession's bootstrap). */
  bootstrap(code: string, role: "host" | "join"): void;
  /** Linked and agreed: the lobby, still open, is the match's from here. */
  started(choice: MenuChoice, lobby: L): void;
  /** The state changed outside a press: redraw. */
  changed(): void;
}

export class OnlinePanel<L extends OnlineLobby> {
  private lobby: L | null = null;

  constructor(
    readonly state: OnlineState,
    private readonly deps: OnlineDeps<L>,
  ) {}

  setName(raw: string): void {
    if (this.state.busy) return;
    this.state.name = raw.slice(0, NAME_LIMIT);
    this.state.status = "";
  }

  setCode(raw: string): void {
    if (this.state.busy) return;
    this.state.code = raw.toUpperCase().slice(0, CODE_LENGTH);
    this.state.status = "";
  }

  setSoldOut(soldOut: boolean): void {
    this.state.soldOut = soldOut;
  }

  /** "Create Game": a private lobby of one's own, under a fresh code. */
  create(): void {
    if (!canCreate(this.state)) return;
    const code = this.deps.randomCode();
    this.deps.bootstrap(code, "host");
    this.open({ mode: "p2p", code }, code);
  }

  /** "Join": the lobby of the typed code. */
  join(): void {
    const s = this.state;
    if (s.busy) return;
    if (!named(s)) {
      s.status = t("net.enterName");
      return;
    }
    const code = normalizeRoomCode(s.code);
    if (!code) {
      s.status = t("net.enterCode");
      return;
    }
    this.deps.bootstrap(code, "join");
    this.open({ mode: "p2p", code }, "");
  }

  /** CANCEL, Escape or the other tab: the session is closed, the panel idle. */
  cancel(): void {
    const l = this.lobby;
    if (!l) return;
    this.idle("");
    l.onChange = null;
    l.close();
  }

  private idle(status: string): void {
    this.lobby = null;
    this.state.busy = false;
    this.state.own = "";
    this.state.status = status;
  }

  private open(choice: MenuChoice, own: string): void {
    const s = this.state;
    const name = s.name.trim();
    this.deps.storeName(name);
    s.busy = true;
    s.own = own;
    s.status = "";
    const l = this.deps.connect(choice, name);
    this.lobby = l;
    const follow = (): void => {
      if (this.lobby !== l) return;
      if (l.phase === "started") {
        this.idle("");
        l.onChange = null;
        this.deps.started(choice, l);
      } else if (l.phase === "failed" || l.phase === "gone") {
        this.idle(l.phase === "gone" ? t("box.peerGone") : l.status);
        l.onChange = null;
      } else {
        s.status = l.phase === "linked" ? t("net.connectingOpponent") : l.status;
      }
      this.deps.changed();
    };
    l.onChange = follow;
    follow();
  }
}

/**
 * A press on a tab. While the page is not free (a dialog, a movie, the intro
 * or the loading screen is up) it does nothing; leaving Multiplayer closes
 * its session. Returns the tab that is selected afterwards.
 */
export function pressTab<L extends OnlineLobby>(
  current: MenuTab,
  wanted: MenuTab,
  free: boolean,
  panel: OnlinePanel<L>,
): MenuTab {
  if (!free) return current;
  if (wanted === "solo") panel.cancel();
  return wanted;
}

/** Escape on the free page closes a busy session; true when it did. */
export function pressEscape<L extends OnlineLobby>(
  tab: MenuTab,
  free: boolean,
  panel: OnlinePanel<L>,
): boolean {
  if (!free || tab !== "online" || !panel.state.busy) return false;
  panel.cancel();
  return true;
}
