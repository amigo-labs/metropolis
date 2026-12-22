// Coming back to a relay match after a reload (docs/specs/online-rejoin.md):
// what the tab remembers of the match it is in, and what to try next when the
// relay refuses. Pure of the DOM and the network; main.ts opens the transports.

import {
  ERR_BAD_REJOIN,
  ERR_ROOM_FULL,
  ERR_VERSION_MISMATCH,
  type MatchConfig,
  MAX_PLAYERS,
  SIM_VERSION,
  type SimState,
} from "@metropolis/sim";
import { t } from "../i18n/locale";
import type { MessageKey } from "../i18n/messages";
import type { NetCallbacks } from "./lockstep";

/** How long to wait before asking for a slot its old connection still holds. */
export const REJOIN_RETRY_MS = 2_000;
/** How often to ask before giving up: the relay notices a dead socket by then. */
export const REJOIN_TRIES = 30;

/** The slot and the agreed config of the relay match this tab is in. */
export interface RejoinRecord {
  readonly slot: number;
  readonly config: MatchConfig;
}

/** The tab's storage, asked for when it is used: a blocked one throws on access. */
type Store = () => Pick<Storage, "getItem" | "setItem" | "removeItem">;

const key = (code: string): string => `metropolis.relay.${code}`;

export function storeRejoin(store: Store, code: string, record: RejoinRecord): void {
  try {
    store().setItem(key(code), JSON.stringify(record));
  } catch {
    // no storage: the match plays, a reload joins afresh
  }
}

export function clearRejoin(store: Store, code: string): void {
  try {
    store().removeItem(key(code));
  } catch {
    // no storage: nothing was kept
  }
}

/** The record of `code`, or null: none, unreadable, or another sim version's. */
export function readRejoin(store: Store, code: string): RejoinRecord | null {
  try {
    const record = JSON.parse(store().getItem(key(code)) ?? "null") as RejoinRecord | null;
    if (record?.config?.simVersion !== SIM_VERSION) return null;
    const { slot } = record;
    return Number.isInteger(slot) && slot >= 0 && slot < MAX_PLAYERS ? record : null;
  } catch {
    return null;
  }
}

/**
 * `inner` with the record kept in step with the match: stored when it starts,
 * dropped when it is won or desyncs, and when the room gave out a fresh lobby.
 * A step is `onStep`, then `onEvents` (its sounds and effects), then
 * `onStepped`; a tick replayed while catching up has no `onEvents`, because
 * what it would sound and look like is minutes old.
 */
export function keepingRecord(
  store: Store,
  code: string,
  rejoined: boolean,
  replay: { readonly active: boolean },
  inner: Omit<NetCallbacks, "onStep"> & {
    onStep(sim: SimState): void;
    onEvents(events: SimState["events"]): void;
    onStepped(): void;
  },
): NetCallbacks {
  let slot = 0;
  let recorded = false;
  const drop = (): void => {
    recorded = false;
    clearRejoin(store, code);
  };
  return {
    ...inner,
    onStep: (_tick, sim) => {
      inner.onStep(sim);
      if (!replay.active) inner.onEvents(sim.events);
      inner.onStepped();
      if (recorded && sim.winner >= 0) drop();
    },
    onWelcome: (seat, config) => {
      slot = seat;
      if (!rejoined) drop();
      inner.onWelcome?.(seat, config);
    },
    onStart: (sim, config) => {
      recorded = true;
      storeRejoin(store, code, { slot, config });
      inner.onStart?.(sim, config);
    },
    onDesync: (tick, bytes) => {
      drop();
      inner.onDesync?.(tick, bytes);
    },
  };
}

const ERROR_KEY: Record<number, MessageKey> = {
  1: "net.error.1",
  2: "net.error.2",
  3: "net.error.3",
  4: "net.error.4",
};

/**
 * What the player reads when a room or lobby refuses for good. The original's
 * refusals all read "Connection Denied!" (join_dialog.c, the 0x13 arm): a
 * version mismatch and a second joiner alike.
 */
export function netErrorText(
  errCode: number,
  where: "net.cannotJoinRoom" | "net.cannotJoinLobby",
  code: string,
): string {
  if (errCode === ERR_VERSION_MISMATCH || errCode === ERR_ROOM_FULL) return t("net.denied");
  return t(where, { code, reason: t(ERROR_KEY[errCode] ?? "net.error.unknown") });
}

/** One attempt to get into a room. */
export interface RelayAttempt {
  /** Ask for the slot of the record, or join as a newcomer. */
  readonly as: "rejoin" | "join";
  /** Rejoins asked for so far, this one included. */
  readonly tries: number;
  readonly delayMs: number;
}

export function firstAttempt(record: RejoinRecord | null): RelayAttempt {
  return record ? { as: "rejoin", tries: 1, delayMs: 0 } : { as: "join", tries: 0, delayMs: 0 };
}

/**
 * What to try after the relay answered `last` with `code`; null gives up. It
 * says "bad rejoin" both when it has forgotten the match and when the slot's
 * old connection is still up. A fresh join tells the two apart: it opens a new
 * lobby in the first case and is refused, "room full", in the second.
 */
export function nextAttempt(last: RelayAttempt, code: number): RelayAttempt | null {
  if (last.as === "rejoin") {
    return code === ERR_BAD_REJOIN ? { as: "join", tries: last.tries, delayMs: 0 } : null;
  }
  if (last.tries === 0 || last.tries >= REJOIN_TRIES || code !== ERR_ROOM_FULL) return null;
  return { as: "rejoin", tries: last.tries + 1, delayMs: REJOIN_RETRY_MS };
}

/** A client further behind than this replays the gap instead of living it. */
export const CATCH_UP_TICKS = 15;
/** How much of a frame the replay may take, in ms: the page stays responsive. */
export const CATCH_UP_BUDGET_MS = 24;

/** What the catch-up needs of the lockstep. */
export interface CatchUpNet {
  readonly ticksBehind: number;
  tryStep(): boolean;
}

/** Whether a catch-up is running: its ticks are neither heard nor seen. */
export const replay = { active: false };

/**
 * Simulates the confirmed ticks a rejoined client is behind, for at most
 * CATCH_UP_BUDGET_MS of this frame. True when it did, so the frame's normal
 * stepping is skipped; a client that keeps up is never touched.
 */
export function catchUp(net: CatchUpNet, now: () => number): boolean {
  if (net.ticksBehind <= CATCH_UP_TICKS) return false;
  const until = now() + CATCH_UP_BUDGET_MS;
  replay.active = true;
  while (net.ticksBehind > 0 && net.tryStep()) if (now() >= until) break;
  replay.active = false;
  return true;
}
