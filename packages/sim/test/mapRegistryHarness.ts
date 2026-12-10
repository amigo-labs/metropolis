// Run as its own process by mapRegistry.test.ts: `bun test` preloads every
// arena, and what the registry does with NOTHING registered can only be seen
// in a process that never imported the all-arenas module. Prints one JSON line.

import laCantina from "../maps/la-cantina.json";
import {
  getMapById,
  isMapRegistered,
  LA_CANTINA_ID,
  LAYERED_TEST_ID,
  MAP_REGISTRY,
  type MapJson,
  registerMap,
  TEST_MAP_ID,
} from "../src/index";

function thrown(run: () => unknown): string {
  try {
    run();
    return "";
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

const json = laCantina as unknown as MapJson;
const out = {
  registry: MAP_REGISTRY.map((m) => `${m.id}|${m.displayName}`),
  registeredAtStart: MAP_REGISTRY.map((m) => isMapRegistered(m.id)),
  testMapSize: getMapById(TEST_MAP_ID).size,
  layeredId: getMapById(LAYERED_TEST_ID).id,
  notLoaded: thrown(() => getMapById(LA_CANTINA_ID)),
  unknown: thrown(() => getMapById("no-such-arena")),
  foreign: thrown(() => registerMap({ ...json, id: "no-such-arena" })),
  foreignRegistered: isMapRegistered("no-such-arena"),
  testMapId: thrown(() => registerMap({ ...json, id: TEST_MAP_ID })),
  broken: thrown(() => registerMap({ ...json, heights: [] })),
  brokenRegistered: isMapRegistered(LA_CANTINA_ID),
  first: "",
  second: "",
  spawnAfterSecond: 0,
  spawnWanted: 0,
};
out.first = thrown(() => registerMap(json));
out.spawnWanted = getMapById(LA_CANTINA_ID).spawns[0].x;
// The same id again with other data: the first registration stays.
const other = structuredClone(json);
other.spawns[0].x += 7;
out.second = thrown(() => registerMap(other));
out.spawnAfterSecond = getMapById(LA_CANTINA_ID).spawns[0].x;
console.log(JSON.stringify(out));
