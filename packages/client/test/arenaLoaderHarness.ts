// Run as its own process by arenaLoader.test.ts: `bun test` preloads every
// arena, and the loader's work is only visible where none is registered.
// Prints one JSON line.

import { getMapById, isMapRegistered, MAP_REGISTRY, type MapJson } from "@metropolis/sim";
import { type ArenaFetch, ensureAllArenas, ensureArena } from "../src/arenaLoader";

async function failure(run: Promise<void>): Promise<string> {
  try {
    await run;
    return "";
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

const asked: string[] = [];
const nameOf = (url: URL): string => url.pathname.split("/").pop() ?? "";
const fromDisk: ArenaFetch = async (url) => {
  asked.push(nameOf(url));
  return (await Bun.file(url).json()) as unknown;
};
const down: ArenaFetch = (url) => {
  asked.push(nameOf(url));
  return Promise.reject(new Error("offline"));
};

const out: Record<string, unknown> = {};
// A request that fails: nothing registered, and the next call asks again.
out.offline = await failure(ensureArena("la-cantina", down));
out.afterOffline = isMapRegistered("la-cantina");
// What a single-page-app fallback answers a missing file with, and other data.
out.html = await failure(ensureArena("la-cantina", () => Promise.resolve("<!doctype html>")));
out.otherArena = await failure(
  ensureArena("la-cantina", async (url) => Bun.file(new URL("bug-hunt.json", url)).json()),
);
out.broken = await failure(
  ensureArena("la-cantina", async (url) => ({
    ...((await Bun.file(url).json()) as MapJson),
    heights: [],
  })),
);
out.afterBroken = isMapRegistered("la-cantina");
asked.length = 0;
// Two askers at once share one request; a registered arena asks nothing.
await Promise.all([ensureArena("la-cantina", fromDisk), ensureArena("la-cantina", fromDisk)]);
await ensureArena("la-cantina", fromDisk);
out.sharedAsks = [...asked];
out.size = getMapById("la-cantina").size;
// The default fetch, on the bundler's URL form (a file URL under Bun).
out.defaultFetch = await failure(ensureArena("bug-hunt"));
out.bugHunt = isMapRegistered("bug-hunt");
// The built-in test maps and an unknown id ask nothing.
asked.length = 0;
await ensureArena("test-128", down);
await ensureArena("layered-test", down);
await ensureArena("no-such-arena", down);
out.nonArenaAsks = [...asked];
// All arenas with one of them unreachable: the others stay, a retry asks only it.
const venicDown: ArenaFetch = (url) =>
  nameOf(url) === "venice-beach.json" ? down(url) : fromDisk(url);
asked.length = 0;
out.allFailed = await failure(ensureAllArenas(venicDown));
out.afterPartial = MAP_REGISTRY.map((m) => isMapRegistered(m.id));
asked.length = 0;
out.retry = await failure(ensureAllArenas(fromDisk));
out.retryAsks = [...asked];
out.afterRetry = MAP_REGISTRY.map((m) => isMapRegistered(m.id));
console.log(JSON.stringify(out));
