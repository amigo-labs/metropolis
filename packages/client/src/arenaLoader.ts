// The arenas' map data, fetched when it is needed (docs/specs/lazy-maps.md,
// ADR-006): the sim imports none, and this module is its host's side of that —
// it fetches an arena's JSON and registers it (registerMap), after which
// getMapById answers for it synchronously everywhere.
//
// Each arena is its own file of the build. `new URL(<literal>, import.meta.url)`
// is the form the bundler turns into a hashed asset URL, so the six lines stay
// literal; under Bun (the tests) the same expression is a file URL that fetch
// reads from disk.

import {
  BUG_HUNT_ID,
  HOLLYWOOD_KEYS_ID,
  isMapRegistered,
  LA_CANTINA_ID,
  MAP_REGISTRY,
  type MapJson,
  PROVING_GROUND_ID,
  registerMap,
  URBAN_JUNGLE_ID,
  VENICE_BEACH_ID,
} from "@metropolis/sim";

const URLS: Readonly<Record<string, URL>> = {
  [URBAN_JUNGLE_ID]: new URL("../../sim/maps/urban-jungle.json", import.meta.url),
  [PROVING_GROUND_ID]: new URL("../../sim/maps/proving-ground.json", import.meta.url),
  [LA_CANTINA_ID]: new URL("../../sim/maps/la-cantina.json", import.meta.url),
  [BUG_HUNT_ID]: new URL("../../sim/maps/bug-hunt.json", import.meta.url),
  [HOLLYWOOD_KEYS_ID]: new URL("../../sim/maps/hollywood-keys.json", import.meta.url),
  [VENICE_BEACH_ID]: new URL("../../sim/maps/venice-beach.json", import.meta.url),
};

/** How an arena's JSON is fetched; the tests put their own in its place. */
export type ArenaFetch = (url: URL) => Promise<unknown>;

const fetchJson: ArenaFetch = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
};

/** Loads in flight, by arena: two askers share one request. */
const pending = new Map<string, Promise<void>>();

/**
 * Resolves once `getMapById(mapId)` can answer: at once for an arena that is
 * registered and for an id that is no selectable arena (the built-in test
 * maps; an unknown id stays getMapById's error to raise), else after its data
 * is fetched and registered.
 *
 * Rejects when the arena cannot be loaded — the request fails, or what arrives
 * is not its map data (an HTML fallback page, another arena, a file the sim's
 * validation refuses). Nothing is registered then, and the next call asks
 * again.
 */
export function ensureArena(mapId: string, get: ArenaFetch = fetchJson): Promise<void> {
  if (isMapRegistered(mapId)) return Promise.resolve();
  const url = URLS[mapId];
  if (url === undefined) return Promise.resolve();
  const running = pending.get(mapId);
  if (running) return running;
  const load = get(url)
    .then((json) => {
      const data = json as MapJson | null;
      if (typeof data !== "object" || data === null || data.id !== mapId) {
        throw new Error(`not the map data of "${mapId}"`);
      }
      registerMap(data);
    })
    .finally(() => {
      pending.delete(mapId);
    });
  pending.set(mapId, load);
  return load;
}

/**
 * Every selectable arena, for a client about to open an online match: the host
 * names the arena only at the start signal, and the lockstep builds its sim at
 * once. Waits for all six before it settles, so the arenas that arrive stay
 * registered when another fails; rejects with the first failure.
 */
export async function ensureAllArenas(get: ArenaFetch = fetchJson): Promise<void> {
  const results = await Promise.allSettled(MAP_REGISTRY.map((info) => ensureArena(info.id, get)));
  for (const r of results) if (r.status === "rejected") throw r.reason;
}
