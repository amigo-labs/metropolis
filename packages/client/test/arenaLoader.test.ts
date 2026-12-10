// The client's side of the map registry (docs/specs/lazy-maps.md): an arena's
// data is fetched and registered when it is asked for, a failed load registers
// nothing and can be tried again.

import { describe, expect, test } from "bun:test";
import { tmpdir } from "node:os";
import { join } from "node:path";

interface Harness {
  offline: string;
  afterOffline: boolean;
  html: string;
  otherArena: string;
  broken: string;
  afterBroken: boolean;
  sharedAsks: string[];
  size: number;
  defaultFetch: string;
  bugHunt: boolean;
  nonArenaAsks: string[];
  allFailed: string;
  afterPartial: boolean[];
  retry: string;
  retryAsks: string[];
  afterRetry: boolean[];
}

describe("the arena loader, in a process with nothing registered", () => {
  const run = Bun.spawnSync(["bun", "run", join(import.meta.dir, "arenaLoaderHarness.ts")], {
    cwd: tmpdir(), // no bunfig, no preload
  });
  if (run.exitCode !== 0) throw new Error(run.stderr.toString());
  const h = JSON.parse(run.stdout.toString().trim().split("\n").pop() ?? "{}") as Harness;

  test("a failed request registers nothing (AC-13)", () => {
    expect(h.offline).toBe("offline");
    expect(h.afterOffline).toBe(false);
  });

  test("an answer that is not the arena's map data counts as a failure", () => {
    expect(h.html).toContain("la-cantina");
    expect(h.otherArena).toContain("la-cantina");
    expect(h.broken).not.toBe("");
    expect(h.afterBroken).toBe(false);
  });

  test("the next call asks again, askers at once share one request, a loaded arena asks nothing", () => {
    expect(h.sharedAsks).toEqual(["la-cantina.json"]);
    expect(h.size).toBe(241);
  });

  test("the default fetch reads the bundler's URL", () => {
    expect(h.defaultFetch).toBe("");
    expect(h.bugHunt).toBe(true);
  });

  test("the built-in test maps and an unknown id fetch nothing", () => {
    expect(h.nonArenaAsks).toEqual([]);
  });

  test("all arenas: one failing rejects, the others stay, a retry asks only for it (AC-14)", () => {
    expect(h.allFailed).toBe("offline");
    expect(h.afterPartial).toEqual([true, true, true, true, true, false]);
    expect(h.retry).toBe("");
    expect(h.retryAsks).toEqual(["venice-beach.json"]);
    expect(h.afterRetry).toEqual([true, true, true, true, true, true]);
  });
});
