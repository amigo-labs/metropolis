// The map registry (docs/specs/lazy-maps.md, ADR-006): the sim's main entry
// carries no arena, a host registers what it needs, and getMapById answers for
// what is registered.

import { describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getMapById, isMapRegistered, loadMapFromJson, MAP_REGISTRY, type MapJson } from "../src";

const SIM = join(import.meta.dir, "..");
const ROOT = join(SIM, "..", "..");

interface Harness {
  registry: string[];
  registeredAtStart: boolean[];
  testMapSize: number;
  layeredId: string;
  notLoaded: string;
  unknown: string;
  foreign: string;
  foreignRegistered: boolean;
  testMapId: string;
  broken: string;
  brokenRegistered: boolean;
  first: string;
  second: string;
  spawnAfterSecond: number;
  spawnWanted: number;
}

function harness(): Harness {
  const run = Bun.spawnSync(["bun", "run", join(import.meta.dir, "mapRegistryHarness.ts")], {
    cwd: tmpdir(), // no bunfig, no preload: a process with nothing registered
  });
  if (run.exitCode !== 0) throw new Error(run.stderr.toString());
  return JSON.parse(run.stdout.toString().trim().split("\n").pop() ?? "{}") as Harness;
}

describe("the map registry with nothing registered", () => {
  const h = harness();

  test("lists the six selectable arenas, in order, without their data (AC-04)", () => {
    expect(h.registry).toEqual([
      "urban-jungle|Urban Jungle",
      "proving-ground|Proving Ground",
      "la-cantina|La Cantina",
      "bug-hunt|Bug Hunt",
      "hollywood-keys|Hollywood Keys",
      "venice-beach|Venice Beach",
    ]);
    expect(h.registeredAtStart).toEqual([false, false, false, false, false, false]);
  });

  test("resolves the built-in test maps (AC-05)", () => {
    expect(h.testMapSize).toBe(128);
    expect(h.layeredId).toBe("layered-test");
  });

  test("says a selectable arena is not loaded, and an unknown id is unknown (AC-03)", () => {
    expect(h.notLoaded).toContain("la-cantina");
    expect(h.notLoaded).toContain("not loaded");
    expect(h.unknown).toBe("unknown map id: no-such-arena");
  });

  test("refuses data whose id is no selectable arena (AC-19)", () => {
    expect(h.foreign).toContain("no-such-arena");
    expect(h.foreignRegistered).toBe(false);
    expect(h.testMapId).not.toBe("");
  });

  test("registers nothing when the data fails validation", () => {
    expect(h.broken).not.toBe("");
    expect(h.brokenRegistered).toBe(false);
  });

  test("keeps the first registration of an id (AC-06)", () => {
    expect(h.first).toBe("");
    expect(h.second).toBe("");
    expect(h.spawnAfterSecond).toBe(h.spawnWanted);
  });
});

describe("the map registry with every arena registered", () => {
  test("answers with what loadMapFromJson builds from the committed JSON (AC-02)", () => {
    for (const info of MAP_REGISTRY) {
      expect(isMapRegistered(info.id)).toBe(true);
      const json = JSON.parse(
        readFileSync(join(SIM, "maps", `${info.id}.json`), "utf8"),
      ) as MapJson;
      expect(getMapById(info.id)).toEqual(loadMapFromJson(json));
    }
  });
});

describe("the sim's main entry", () => {
  test("bundles no arena data; the all-arenas module bundles all of it (AC-01)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "simentry-"));
    try {
      const size = async (source: string): Promise<number> => {
        const entry = join(dir, "entry.ts");
        writeFileSync(entry, source);
        const built = await Bun.build({ entrypoints: [entry], outdir: join(dir, "out") });
        expect(built.success).toBe(true);
        return built.outputs.reduce((sum, o) => sum + o.size, 0);
      };
      const main = JSON.stringify(join(SIM, "src", "index.ts"));
      const all = JSON.stringify(join(SIM, "src", "allMaps.ts"));
      const bare = await size(
        `import * as sim from ${main};\nconsole.log(Object.keys(sim).length);\n`,
      );
      const full = await size(
        `import ${all};\nimport * as sim from ${main};\nconsole.log(Object.keys(sim).length);\n`,
      );
      // The smallest arena's JSON alone is 1.3 MB; the sim's code is well under it.
      expect(bare).toBeLessThan(1_300_000);
      expect(full - bare).toBeGreaterThan(8_000_000);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

/** Every .ts under dir that is not a test, node_modules aside. */
function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "test") continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sources(path, out);
    else if (name.endsWith(".ts")) out.push(path);
  }
  return out;
}

describe("the tools", () => {
  test("register every arena wherever they resolve one by id (AC-08)", () => {
    const missing: string[] = [];
    for (const file of sources(join(ROOT, "tools"))) {
      const text = readFileSync(file, "utf8");
      if (!/\b(getMapById|simulateReplayHashes)\(/.test(text)) continue;
      if (!/^import ".*(@metropolis\/sim\/all-maps|sim\/src\/allMaps)";$/m.test(text)) {
        missing.push(file.slice(ROOT.length + 1));
      }
    }
    expect(missing).toEqual([]);
  });
});
