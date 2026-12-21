// Coming back to a relay match (net/relayRejoin.ts, docs/specs/online-rejoin.md).
// The wiring in main.ts is driven in a browser by `bun run smoke`.

import { describe, expect, it } from "bun:test";
import {
  createSim,
  DEFAULT_DIFFICULTIES,
  DEFAULT_LOADOUTS,
  ERR_BAD_REJOIN,
  ERR_ROOM_FULL,
  ERR_VERSION_MISMATCH,
  getMapById,
  LA_CANTINA_ID,
  type MatchConfig,
  SIM_VERSION,
} from "@metropolis/sim";
import { t } from "../src/i18n/locale";
import {
  CATCH_UP_BUDGET_MS,
  CATCH_UP_TICKS,
  catchUp,
  clearRejoin,
  firstAttempt,
  keepingRecord,
  netErrorText,
  nextAttempt,
  readRejoin,
  replay,
  storeRejoin,
} from "../src/net/relayRejoin";

const CONFIG: MatchConfig = {
  simVersion: SIM_VERSION,
  seed: 7,
  mapId: LA_CANTINA_ID,
  wardenPlayer: -1,
  wardenDifficulty: 0,
  difficulties: DEFAULT_DIFFICULTIES,
  loadouts: DEFAULT_LOADOUTS,
  extraWeapons: 0,
};

function memoryStore() {
  const kv = new Map<string, string>();
  const store = {
    getItem: (k: string) => kv.get(k) ?? null,
    setItem: (k: string, v: string) => void kv.set(k, v),
    removeItem: (k: string) => void kv.delete(k),
  };
  return { kv, store: () => store };
}

describe("the rejoin record", () => {
  it("AC-01: is kept per code, read back whole, and dropped", () => {
    const { store } = memoryStore();
    storeRejoin(store, "ABCDE", { slot: 1, config: CONFIG });
    expect(readRejoin(store, "ABCDE")).toEqual({ slot: 1, config: CONFIG });
    expect(readRejoin(store, "OTHER")).toBe(null);
    clearRejoin(store, "ABCDE");
    expect(readRejoin(store, "ABCDE")).toBe(null);
  });

  it("AC-02: another sim version's, or a broken one, counts as none", () => {
    const { kv, store } = memoryStore();
    storeRejoin(store, "ABCDE", { slot: 0, config: { ...CONFIG, simVersion: SIM_VERSION - 1 } });
    expect(readRejoin(store, "ABCDE")).toBe(null);
    storeRejoin(store, "ABCDE", { slot: 2, config: CONFIG });
    expect(readRejoin(store, "ABCDE")).toBe(null);
    for (const k of kv.keys()) kv.set(k, "{");
    expect(readRejoin(store, "ABCDE")).toBe(null);
  });

  it("lives without storage", () => {
    const blocked = (): Storage => {
      throw new Error("SecurityError");
    };
    expect(() => storeRejoin(blocked, "ABCDE", { slot: 0, config: CONFIG })).not.toThrow();
    expect(() => clearRejoin(blocked, "ABCDE")).not.toThrow();
    expect(readRejoin(blocked, "ABCDE")).toBe(null);
  });
});

describe("the record of a match in play", () => {
  function match(rejoined = false) {
    const { store } = memoryStore();
    const replay = { active: false };
    const steps: boolean[] = [];
    const cb = keepingRecord(store, "ABCDE", rejoined, replay, {
      sampleInput: () => ({ buttons: 0 }),
      onStep: (_tick, _sim, replaying) => void steps.push(replaying),
    });
    const sim = createSim(getMapById(LA_CANTINA_ID), 1);
    return { store, replay, steps, cb, sim, kept: () => readRejoin(store, "ABCDE") };
  }

  it("AC-01: a match keeps its record until it is won or desyncs", () => {
    for (const end of ["won", "desync"]) {
      const { cb, sim, kept } = match();
      cb.onWelcome?.(1, CONFIG);
      expect(kept()).toBe(null);
      cb.onStart?.(sim, CONFIG);
      cb.onStep?.(0, sim);
      expect(kept()).toEqual({ slot: 1, config: CONFIG });
      if (end === "won") {
        sim.winner = 0;
        cb.onStep?.(1, sim);
      } else {
        cb.onDesync?.(1, new Uint8Array());
      }
      expect(kept()).toBe(null);
    }
  });

  it("AC-01: a fresh lobby drops an old record, a slot given back keeps it", () => {
    for (const rejoined of [false, true]) {
      const { store, cb, kept } = match(rejoined);
      storeRejoin(store, "ABCDE", { slot: 1, config: CONFIG });
      cb.onWelcome?.(1, CONFIG);
      expect(kept() !== null).toBe(rejoined);
    }
  });

  it("AC-04: a replayed tick is marked, a lived one is not", () => {
    const { cb, sim, steps } = match(true);
    const seen: boolean[] = [];
    const net = {
      ticksBehind: 20,
      tryStep: () => {
        net.ticksBehind--;
        seen.push(replay.active);
        return true;
      },
    };
    catchUp(net, () => 0);
    expect(seen).toEqual(Array(20).fill(true));
    expect(replay.active).toBe(false);
    const flag = { active: true };
    const marked = keepingRecord(memoryStore().store, "ABCDE", true, flag, {
      sampleInput: () => ({ buttons: 0 }),
      onStep: (_tick, _sim, replaying) => void steps.push(replaying),
    });
    marked.onStep?.(0, sim);
    cb.onStep?.(1, sim);
    expect(steps).toEqual([true, false]);
  });
});

describe("the attempts to get into a room", () => {
  const record = { slot: 1, config: CONFIG };

  it("AC-02: a record asks for its slot, no record joins", () => {
    expect(firstAttempt(record).as).toBe("rejoin");
    expect(firstAttempt(null).as).toBe("join");
  });

  it("AC-03: a refused slot is tried as a fresh join, then again after 2 s, 30 times", () => {
    let attempt = firstAttempt(record);
    let rejoins = 1;
    let waited = 0;
    for (;;) {
      const join = nextAttempt(attempt, ERR_BAD_REJOIN);
      expect(join).toMatchObject({ as: "join", delayMs: 0 });
      const again = join && nextAttempt(join, ERR_ROOM_FULL);
      if (!again) break;
      expect(again).toMatchObject({ as: "rejoin", delayMs: 2_000 });
      waited += again.delayMs;
      rejoins++;
      attempt = again;
    }
    expect(rejoins).toBe(30);
    expect(waited).toBe(58_000);
  });

  it("AC-03: a newcomer is refused at once, and so is another version", () => {
    expect(nextAttempt(firstAttempt(null), ERR_ROOM_FULL)).toBe(null);
    expect(nextAttempt(firstAttempt(record), ERR_VERSION_MISMATCH)).toBe(null);
  });

  it("AC-03: a refusal reads as the original's", () => {
    expect(netErrorText(ERR_ROOM_FULL, "net.cannotJoinRoom", "ABCDE")).toBe(t("net.denied"));
    expect(netErrorText(ERR_VERSION_MISMATCH, "net.cannotJoinRoom", "ABCDE")).toBe(t("net.denied"));
    expect(netErrorText(ERR_BAD_REJOIN, "net.cannotJoinRoom", "ABCDE")).toContain("ABCDE");
  });
});

describe("catching up", () => {
  /** A net `behind` ticks back whose steps take `stepMs` each. */
  function fake(behind: number, stepMs: number) {
    let clock = 0;
    const net = {
      ticksBehind: behind,
      tryStep: () => {
        net.ticksBehind--;
        clock += stepMs;
        return true;
      },
    };
    return { net, now: () => clock };
  }

  it("AC-04: more than 15 ticks behind it simulates many a frame, within the budget", () => {
    const { net, now } = fake(1000, 1);
    expect(catchUp(net, now)).toBe(true);
    expect(net.ticksBehind).toBe(1000 - CATCH_UP_BUDGET_MS);
    const quick = fake(1000, 0);
    catchUp(quick.net, quick.now);
    expect(quick.net.ticksBehind).toBe(0);
  });

  it("AC-04: a client that keeps up is left to the frame loop", () => {
    expect(CATCH_UP_TICKS).toBe(15);
    const { net, now } = fake(15, 1);
    expect(catchUp(net, now)).toBe(false);
    expect(net.ticksBehind).toBe(15);
  });
});
