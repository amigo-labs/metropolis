// Coming back to a relay match after a reload (docs/specs/online-rejoin.md):
// what the tab remembers of the match it is in, and what to try next when the
// relay refuses. Pure of the DOM and the network; main.ts opens the transports.

import {
  ERR_BAD_REJOIN,
  ERR_ROOM_FULL,
  type MatchConfig,
  MAX_PLAYERS,
  SIM_VERSION,
} from "@metropolis/sim";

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

/**
 * Simulates the confirmed ticks a rejoined client is behind, for at most
 * CATCH_UP_BUDGET_MS of this frame. True when it did, so the frame's normal
 * stepping is skipped; a client that keeps up is never touched.
 */
export function catchUp(net: CatchUpNet, now: () => number): boolean {
  if (net.ticksBehind <= CATCH_UP_TICKS) return false;
  const until = now() + CATCH_UP_BUDGET_MS;
  while (net.ticksBehind > 0 && net.tryStep()) if (now() >= until) break;
  return true;
}
