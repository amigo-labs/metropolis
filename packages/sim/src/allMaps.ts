// Every selectable arena, registered: `import "@metropolis/sim/all-maps"` for
// its side effect. For tools and tests, which run where all the data is on
// disk anyway. NOT part of the sim's main entry and never imported by the
// client, whose point is to fetch one arena at a time (ADR-006,
// docs/specs/lazy-maps.md).

import bugHuntJson from "../maps/bug-hunt.json";
import hollywoodKeysJson from "../maps/hollywood-keys.json";
import laCantinaJson from "../maps/la-cantina.json";
import provingGroundJson from "../maps/proving-ground.json";
import urbanJungleJson from "../maps/urban-jungle.json";
import veniceBeachJson from "../maps/venice-beach.json";
import { type MapJson, registerMap } from "./map";

const ALL: readonly MapJson[] = [
  urbanJungleJson,
  provingGroundJson,
  laCantinaJson,
  bugHuntJson,
  hollywoodKeysJson,
  veniceBeachJson,
];
for (const json of ALL) registerMap(json);
