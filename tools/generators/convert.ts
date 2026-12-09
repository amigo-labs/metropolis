// Converts extracted Future Cop: L.A.P.D. mission terrains into committed
// amigo-metropolis map JSONs (packages/sim/maps/<id>.json) — one ArenaSpec per
// Precinct Assault arena below.
//
// Like genDistrict01.ts, this runs at AUTHORING time only: the committed JSON
// is the deterministic artifact (heights are integers in 1/32 m units, parsed
// back to bit-exact floats), so this converter may use any Math.* it likes.
// The determinism guard never scans tools/ — only packages/sim/src.
//
// Source model (Stage 0 extraction, private input, NOT committed):
//   { size:[W,H], tile_size, cellSize, walk_height:int8[H][W], wallsV/wallsH,
//     rank0_wallsV/H, layers[{heights, mask, wallsV, wallsH}],
//     multi_level_points, uses_bridges }
//   walk_height is the walkable-floor height per point in int8 (1/32 m) units,
//     row-major walk_height[y][x] — 1:1 onto the sim's heights[j*size + i].
//
// Stage 1 uses ONLY walk_height (no walls / no water). FCOP grids are
// NON-SQUARE (e.g. Conft 225×257); the sim requires a SQUARE grid, so the
// shorter axis is padded by repeating the edge row/column (a flat void edge —
// no artificial cliff), and every feature is authored inside the real region
// so nothing lands in the padding. No requantization: the int8 walk_height
// value IS the 1/32 m integer stored in the JSON.
//
// Feature authoring (spawns/bases/lanes/spots) is hand-placed per arena from a
// terrain analysis pass: base footprints on flat ground (all structure points
// within ±0.2 m of the plot center), lanes BFS-routed on the walkable graph
// and validated against AVATAR_WALKER_MAX_SLOPE with the same bilinear sampler
// the sim uses. The sanity report below re-checks all of it before commit.
//
// Usage: bun tools/generators/convert.ts [arena-id|all] [src-dir] [--re-repo <path>]
// src-dir defaults to <RE checkout>/extracted/heightmaps (reRepo.ts).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type PlateStack, platesOf } from "./fcopTerrain";
import { requireReRepo } from "./reRepo";

const HEIGHT_SCALE = 0.03125; // 1/32 m — keep in sync with packages/sim/src/map.ts
// Mirrors AVATAR_WALKER_MAX_SLOPE in packages/sim/src/balance.ts. Redeclared, not
// imported, because this file has no workspace imports on purpose (only node
// built-ins and the node-only reRepo.ts): stage 1 runs against the RE's
// heightmap dump without the workspace built. For the same reason it
// cannot use the sim's shared `worstUphillRise` — there is no MapData yet at this
// point, only the raw walk_height grid and the local `sample()` closure. What it
// CAN do is apply the same rule, which the uphill-only check below now does.
const AVATAR_WALKER_MAX_SLOPE = 0.6;

interface TerrainJson {
  container: string;
  size: [number, number];
  tile_size: [number, number];
  cellSize: number;
  walk_height: number[][];
  /** Tile-edge walls: wallsV[r][c]='1' blocks between tile (r,c) and (r,c+1),
   *  wallsH[r][c]='1' between tile (r,c) and (r+1,c). Tile grid = cell grid.
   *  This pair is the UNION over every deck — see `rank0_walls*` below. */
  wallsV: string[];
  wallsH: string[];
  /** The subset of the above that stands on the GROUND deck. Same layout. Newer
   *  extractor field; absent on an older dump, in which case a layered arena
   *  falls back to the union and the carve stays as large as it was. */
  rank0_wallsV?: string[];
  rank0_wallsH?: string[];
  /** Extra stacked walkable surfaces (rank 1..N), each SRC_H×SRC_W: heights in
   *  int8 (1/32 m), '0'/'1' present mask, plus that deck's own wall lattice.
   *  Only consumed for `layered` arenas. */
  layers?: { heights: number[][]; mask: string[]; wallsV?: string[]; wallsH?: string[] }[];
}

type P = [number, number];

interface Plot {
  x: number;
  y: number;
  radius: number;
}

interface BaseSpec {
  gate: Plot;
  core: P;
  groundConsole: P;
  airConsole: P;
  pad: Plot;
  turrets: P[];
}

interface ArenaSpec {
  /** Map id in the sim registry == JSON filename. */
  id: string;
  /** FCOP mission file prefix (private <mission>_terrain.json input). */
  mission: string;
  spawns: { x: number; y: number; yaw: number }[];
  basePlots: Plot[];
  bases: [BaseSpec, BaseSpec];
  lanes: P[][];
  turretSpots: P[];
  outpostSpots: P[];
  dummySpots: P[];
  /** Emit the extractor's stacked decks into the map JSON, and take the GROUND
   *  deck's wall lattice instead of the union over all decks (Hk/Ovmp/Mp). The
   *  three remaining single-story arenas leave this unset — their minor ledges
   *  are not real decks (Stage-0 decision) and they stay byte-identical. */
  layered?: boolean;
  /** Lift the ground onto the deck over every COVERED PIT (`coverPits` below):
   *  a sunken floor the first deck roofs over completely, flush with the floor
   *  around it. Only Conft's ring grates are that; Slim's and Joke's few flush
   *  spots are holes the original's walker drops into, and stay as they are. */
  coveredPits?: boolean;
  /** Seat each deck on the original's plates and carry it onto the cells
   *  those cover (`coverBridgeheads` below). On for every FCOP arena. */
  bridgeheads?: boolean;
}

// --- Arena specs --------------------------------------------------------------

// Conft "Urban Jungle": spawns from original X1Alpha Cact positions inside the
// walkable interior (NOT the outer perimeter apron). Lanes BFS-routed on the
// wall/slope graph between those spawns. Cell-center coordinates.
// LAYERED since SIM_VERSION 67 (fcop-fidelity.md P12): four lifts carry a mech
// from the sunken ring up onto the central platform, and the outpost pads at
// x 86 / 153 stand on a deck the single-storey import had to stamp into the
// ground.
const URBAN_JUNGLE: ArenaSpec = {
  id: "urban-jungle",
  mission: "Conft",
  bridgeheads: true,
  layered: true,
  coveredPits: true,
  spawns: [
    { x: 90.5, y: 71.5, yaw: 1.302 }, // X1Alpha N
    { x: 117.5, y: 169.5, yaw: -1.84 }, // X1Alpha S
  ],
  basePlots: [
    { x: 90.5, y: 71.5, radius: 8 },
    { x: 117.5, y: 169.5, radius: 6 },
  ],
  // Base structures snapped onto the spawn wall-component (not behind walls).
  bases: [
    {
      gate: { x: 94.5, y: 76.5, radius: 4 },
      core: [86.5, 67.5],
      groundConsole: [83.5, 71.5],
      airConsole: [97.5, 71.5],
      pad: { x: 90.5, y: 73.5, radius: 3 },
      turrets: [
        [87.5, 67.5],
        [96.5, 74.5],
        [86.5, 76.5],
        [94.5, 67.5],
      ],
    },
    {
      gate: { x: 117.5, y: 167.5, radius: 4 },
      core: [118.5, 171.5],
      groundConsole: [119.5, 169.5],
      airConsole: [115.5, 169.5],
      pad: { x: 117.5, y: 168.5, radius: 3 },
      turrets: [
        [119.5, 167.5],
        [115.5, 170.5],
        [119.5, 171.5],
        [115.5, 167.5],
      ],
    },
  ],
  lanes: [
    [
      [90.5, 71.5],
      [94.5, 76.5],
      [118.5, 77.5],
      [118.5, 78.5],
      [97.5, 82.5],
      [97.5, 87.5],
      [89.5, 88.5],
      [89.5, 152.5],
      [97.5, 152.5],
      [98.5, 161.5],
      [118.5, 161.5],
      [119.5, 168.5],
      [117.5, 169.5],
    ],
    [
      [90.5, 71.5],
      [91.5, 73.5],
      [106.5, 75.5],
      [118.5, 76.5],
      [118.5, 84.5],
      [117.5, 84.5],
      [113.5, 92.5],
      [112.5, 95.5],
      [112.5, 96.5],
      [119.5, 96.5],
      [119.5, 101.5],
      [117.5, 107.5],
      [117.5, 113.5],
      [113.5, 113.5],
      [112.5, 122.5],
      [112.5, 123.5],
      [113.5, 126.5],
      [118.5, 131.5],
      [118.5, 135.5],
      [122.5, 135.5],
      [120.5, 141.5],
      [120.5, 143.5],
      [112.5, 144.5],
      [112.5, 147.5],
      [113.5, 149.5],
      [115.5, 152.5],
      [117.5, 155.5],
      [119.5, 155.5],
      [119.5, 168.5],
      [117.5, 169.5],
    ],
    [
      [90.5, 71.5],
      [91.5, 73.5],
      [106.5, 75.5],
      [121.5, 77.5],
      [121.5, 78.5],
      [127.5, 79.5],
      [127.5, 96.5],
      [122.5, 96.5],
      [119.5, 97.5],
      [119.5, 100.5],
      [121.5, 100.5],
      [121.5, 101.5],
      [130.5, 106.5],
      [125.5, 138.5],
      [122.5, 138.5],
      [120.5, 139.5],
      [120.5, 142.5],
      [122.5, 143.5],
      [127.5, 144.5],
      [126.5, 161.5],
      [121.5, 161.5],
      [120.5, 168.5],
      [117.5, 169.5],
    ],
  ],
  // Neutrals on the shared walkable component (was: pocket/outpost size-1 cells).
  turretSpots: [
    [88.5, 93.5],
    [108.5, 108.5],
    [99.5, 132.5],
    [119.5, 144.5],
  ],
  outpostSpots: [
    [85.5, 108.5],
    [122.5, 132.5],
  ],
  dummySpots: [
    [94.5, 86.5],
    [97.5, 96.5],
    [111.5, 145.5],
    [113.5, 155.5],
  ],
};

// Slim "Proving Ground" / Joke "Bug Hunt": share features. Spawns from original
// X1Alpha Cact (~88,65 / ~120,175) on the 1 m interior shelves — not the outer
// rim apron. Three BFS corridors (west / mid / east) on the wall graph.
const RIM_SPAWNS = [
  { x: 87.5, y: 64.5, yaw: 1.282 },
  { x: 120.5, y: 175.5, yaw: -1.86 },
];
const RIM_BASE_PLOTS: Plot[] = [
  { x: 87.5, y: 64.5, radius: 9 },
  { x: 120.5, y: 175.5, radius: 9 },
];
// Base structures + consoles are wall-reachable from their X1Alpha spawn.
// Previous authoring packed points onto height shelves that sat behind FCOP
// wall cells, isolating unit buy consoles (ground/air) from the walk graph.
const RIM_BASES: [BaseSpec, BaseSpec] = [
  {
    gate: { x: 89.5, y: 64.5, radius: 4 },
    core: [81.5, 66.5],
    groundConsole: [95.5, 64.5],
    airConsole: [82.5, 66.5],
    pad: { x: 88.5, y: 64.5, radius: 3 },
    turrets: [
      [90.5, 64.5],
      [84.5, 66.5],
      [85.5, 65.5],
      [92.5, 64.5],
    ],
  },
  {
    gate: { x: 121.5, y: 175.5, radius: 4 },
    core: [125.5, 175.5],
    groundConsole: [113.5, 175.5],
    airConsole: [124.5, 175.5],
    pad: { x: 118.5, y: 175.5, radius: 3 },
    turrets: [
      [117.5, 174.5],
      [122.5, 175.5],
      [114.5, 174.5],
      [123.5, 175.5],
    ],
  },
];
const RIM_LANES: P[][] = [
  // West corridor
  [
    [87.5, 64.5],
    [74.5, 64.5],
    [80.5, 175.5],
    [120.5, 175.5],
  ],
  // Mid / east field route
  [
    [87.5, 64.5],
    [85.5, 64.5],
    [85.5, 63.5],
    [101.5, 56.5],
    [144.5, 56.5],
    [152.5, 64.5],
    [152.5, 68.5],
    [159.5, 68.5],
    [159.5, 175.5],
    [156.5, 175.5],
    [155.5, 176.5],
    [138.5, 183.5],
    [132.5, 183.5],
    [127.5, 177.5],
    [125.5, 177.5],
    [117.5, 176.5],
    [117.5, 175.5],
    [120.5, 175.5],
  ],
  // Far-east ring
  [
    [87.5, 64.5],
    [85.5, 64.5],
    [85.5, 63.5],
    [101.5, 56.5],
    [160.5, 56.5],
    [160.5, 183.5],
    [132.5, 183.5],
    [127.5, 177.5],
    [125.5, 177.5],
    [117.5, 176.5],
    [117.5, 175.5],
    [120.5, 175.5],
  ],
];
const RIM_TURRET_SPOTS: P[] = [
  [87.5, 88.5],
  [108.5, 106.5],
  [100.5, 133.5],
  [120.5, 151.5],
];
const RIM_OUTPOST_SPOTS: P[] = [
  [84.5, 106.5],
  [126.5, 134.5],
];
const RIM_DUMMY_SPOTS: P[] = [
  [92.5, 81.5],
  [96.5, 92.5],
  [112.5, 148.5],
  [115.5, 159.5],
];

// LAYERED since SIM_VERSION 65 (fcop-fidelity.md P12): each spawn stands at the
// foot of a shaft whose lift rises onto a 2 m platform. Flattened to one storey,
// the platform and the ramp down from it were gone and the shaft held the mech.
// Joke (bug-hunt) shares this terrain.
const PROVING_GROUND: ArenaSpec = {
  id: "proving-ground",
  mission: "Slim",
  layered: true,
  bridgeheads: true,
  spawns: RIM_SPAWNS,
  basePlots: RIM_BASE_PLOTS,
  bases: RIM_BASES,
  lanes: RIM_LANES,
  turretSpots: RIM_TURRET_SPOTS,
  outpostSpots: RIM_OUTPOST_SPOTS,
  dummySpots: RIM_DUMMY_SPOTS,
};

// Mp "La Cantina": playable area is the walled central building (NOT the outer
// 0.594 m apron). Features from original mission Cact (Mp/actors.json):
//   - Spawns = X1Alpha (ACT 1) at ~(96.1, 69.1) / ~(96.0, 155.0)
//   - Base ring turrets = ACT 8 Turret pads nearest each spawn (4 per base)
//   - Capturable = ACT 36 NeutralTurret on the four mid-compound octagon pads
//   - Dummies = ACT 8/36 pads on the next ring out (target practice)
//   - Outposts = outer NeutralTurret midpoints (east/west)
// Cell-center coordinates; SRC 209×241 pads +X to 241 (no feature offset).
// The terrain is the raw walk_height, and it is CORRECT: measured against the
// committed terrain .glb, all 34 of this arena's pads agree with the art within
// STEP_SNAP (tools/generators/test/terrainCollision.test.ts). An authored
// `padHeights` stamp table used to sit in the spec below claiming otherwise; it
// was stale and is gone — see the note where it stood.
// LAYERED (issue #29): Mp is bridged — uses_bridges, 1566 multi-level points, a
// 2398-cell deck over the road and a 108-cell deck above that. Converting it as
// single-storey charged the bridges' walls to the road running underneath, which
// is what stage 2 then had to carve back open. With the decks emitted and walls
// attributed per deck, the roads are the original's again.
const LA_CANTINA: ArenaSpec = {
  id: "la-cantina",
  mission: "Mp",
  bridgeheads: true,
  layered: true,
  spawns: [
    { x: 96.5, y: 69.5, yaw: Math.PI / 2 }, // X1Alpha S base, faces +y
    { x: 96.5, y: 155.5, yaw: -Math.PI / 2 }, // X1Alpha N base, faces -y
  ],
  basePlots: [
    // Ring turrets sit ~12–17 m from the spawn — plot covers the full ring.
    { x: 96.5, y: 69.5, radius: 18 },
    { x: 96.5, y: 155.5, radius: 18 },
  ],
  bases: [
    {
      gate: { x: 98.5, y: 71.5, radius: 4 },
      core: [95.5, 67.5],
      groundConsole: [98.5, 67.5],
      airConsole: [94.5, 67.5],
      pad: { x: 99.5, y: 71.5, radius: 3 },
      // ACT 8 Turret pads (mesh top ≈ 1.0 m). 107.5/69.5 is wall-blocked;
      // nudged to 107.5/70 so flood connectivity from the spawn still holds.
      turrets: [
        [84.5, 69.5],
        [107.5, 70.0],
        [88.0, 83.0],
        [104.0, 83.0],
      ],
    },
    {
      gate: { x: 98.5, y: 153.5, radius: 4 },
      core: [95.5, 157.5],
      groundConsole: [99.5, 156.5],
      airConsole: [93.5, 156.5],
      pad: { x: 96.5, y: 153.5, radius: 3 },
      turrets: [
        [84.5, 154.5],
        [107.5, 154.5],
        [88.0, 141.0],
        [104.0, 141.0],
      ],
    },
  ],
  // FCOP Mp Cnet[0] dual-ring polylines (same grid frame as fcop-viz / prep_viz).
  // West meanX≈89, east≈104 — symmetric about spawn X 96.5. Regenerating the
  // map JSON also clears wall bits + softens heights along these corridors so
  // sim collision matches the road art (see patchLaCantinaLanes / committed JSON).
  lanes: [
    [
      [96.5, 69.5],
      [97, 75.5],
      [96, 76],
      [96, 82.5],
      [96.5, 84],
      [96.5, 91],
      [92.5, 91],
      [90.5, 89],
      [86.5, 89],
      [82, 84.5],
      [82, 80.5],
      [84, 76.5],
      [84, 74],
      [80.5, 70.5],
      [73.5, 70.5],
      [69.5, 74.5],
      [69.5, 111.5],
      [72, 111.5],
      [80, 111.5],
      [82, 112.5],
      [88, 118],
      [94, 120],
      [96.5, 120],
      [96.5, 120.5],
      [96.5, 125],
      [97, 129],
      [96.5, 132],
      [97, 133],
      [97, 139.5],
      [96, 140.5],
      [96.5, 155.5],
    ],
    [
      [96.5, 69.5],
      [97, 75.5],
      [96, 76],
      [96, 82.5],
      [96.5, 84],
      [96.5, 91],
      [99.5, 91],
      [101.5, 89],
      [105.5, 89],
      [110, 84.5],
      [110, 79.5],
      [107, 76.5],
      [107, 73.5],
      [111, 69.5],
      [118.5, 69.5],
      [123.5, 74.5],
      [123.5, 111],
      [122.5, 112.5],
      [120, 112.5],
      [112, 112.5],
      [111, 112.5],
      [104, 118],
      [100, 120],
      [96.5, 120],
      [96.5, 120.5],
      [96.5, 125],
      [97, 129],
      [96.5, 132],
      [97, 133],
      [97, 139.5],
      [96, 140.5],
      [96.5, 155.5],
    ],
  ],
  // Walkable ACT 36 / ACT 8 pads off the lane graph (west apron pads are
  // wall-disconnected from the X1Alpha spawns).
  turretSpots: [
    [86.5, 103.5],
    [113.5, 100.5],
    [86.5, 120.5],
    [113.5, 123.5],
  ],
  outpostSpots: [
    [91.5, 112.0],
    [125.5, 112.0],
  ],
  dummySpots: [
    [105.5, 103.5],
    [105.5, 120.5],
    [100.5, 94.5],
    [91.5, 94.5],
  ],
  // NO pad-height stamps. There WAS a 20-entry `padHeights` table here, behind a
  // `stampPadHeights` flag nothing ever set, described as "mesh-raycast pad tops"
  // that would make the collision floor match the raised plates the art draws.
  //
  // It was measured against the terrain .glb before being switched on, and it is
  // stale: of the 80 cells it writes, 8 land within 0.3 m of the mesh surface.
  // It would have made things WORSE — at (88,83) the art is at -2.50 and the
  // collision already agrees, and the stamp raises collision to +1.0, i.e. the
  // avatar floating 3.5 m over a pit. The pads it was written for were fixed
  // another way: the #26/#30 frame correction took la-cantina's mesh/heightfield
  // correlation from 0.939 to 0.982, and all 34 of its pads now agree with the
  // art within STEP_SNAP. Deleted rather than left switched off, because a
  // wrong table behind an inviting flag is a trap.
  //
  // `tools/generators/test/terrainCollision.test.ts` pins the agreement, so if a
  // future arena import does need stamps, it will say so with numbers.
};

const BUG_HUNT: ArenaSpec = {
  id: "bug-hunt",
  mission: "Joke",
  layered: true,
  bridgeheads: true,
  spawns: RIM_SPAWNS,
  basePlots: RIM_BASE_PLOTS,
  bases: RIM_BASES,
  lanes: RIM_LANES,
  turretSpots: RIM_TURRET_SPOTS,
  outpostSpots: RIM_OUTPOST_SPOTS,
  dummySpots: RIM_DUMMY_SPOTS,
};

// Hk "Hollywood Keys": LAYERED. Original X1Alpha sits on disconnected decks;
// spawns project to the main walkable ground component nearest those actors
// (W ~63.5,127.5 / E ~240.5,112.5) at -2.97 m. One ground lane along the
// north shelf then east. Upper decks remain traversable-only for v1.
const HOLLYWOOD_KEYS: ArenaSpec = {
  id: "hollywood-keys",
  mission: "Hk",
  bridgeheads: true,
  layered: true,
  spawns: [
    { x: 63.5, y: 127.5, yaw: -0.085 },
    { x: 240.5, y: 112.5, yaw: 3.057 },
  ],
  basePlots: [
    { x: 63.5, y: 127.5, radius: 8 },
    { x: 240.5, y: 112.5, radius: 8 },
  ],
  bases: [
    {
      gate: { x: 63.5, y: 120.5, radius: 4 },
      core: [56.5, 127.5],
      groundConsole: [63.5, 134.5],
      airConsole: [57.5, 127.5],
      pad: { x: 63.5, y: 121.5, radius: 3 },
      turrets: [
        [60.5, 121.5],
        [63.5, 133.5],
        [57.5, 128.5],
        [63.5, 125.5],
      ],
    },
    {
      gate: { x: 240.5, y: 119.5, radius: 4 },
      core: [247.5, 112.5],
      groundConsole: [240.5, 105.5],
      airConsole: [246.5, 112.5],
      pad: { x: 240.5, y: 118.5, radius: 3 },
      turrets: [
        [240.5, 106.5],
        [243.5, 118.5],
        [246.5, 111.5],
        [240.5, 114.5],
      ],
    },
  ],
  lanes: [
    [
      [63.5, 127.5],
      [62.5, 106.5],
      [62.5, 47.5],
      [240.5, 47.5],
      [240.5, 112.5],
    ],
  ],
  turretSpots: [
    [99.5, 132.5],
    [134.5, 114.5],
    [170.5, 124.5],
    [205.5, 108.5],
  ],
  outpostSpots: [
    [124.5, 137.5],
    [180.5, 102.5],
  ],
  dummySpots: [
    [90.5, 125.5],
    [108.5, 124.5],
    [196.5, 116.5],
    [214.5, 115.5],
  ],
};

// Ovmp "Venice Beach": LAYERED. X1Alpha sits on raised decks; spawns sit on
// the main -2 m ground shelves under those decks (N/S at x≈128). One ground
// lane runs the west edge of the shelf corridor.
const VENICE_BEACH: ArenaSpec = {
  id: "venice-beach",
  mission: "Ovmp",
  bridgeheads: true,
  layered: true,
  spawns: [
    { x: 128.5, y: 42.5, yaw: Math.PI / 2 },
    { x: 128.5, y: 245.5, yaw: -Math.PI / 2 },
  ],
  basePlots: [
    { x: 128.5, y: 42.5, radius: 5 },
    { x: 128.5, y: 245.5, radius: 5 },
  ],
  bases: [
    {
      gate: { x: 128.5, y: 44.5, radius: 3 },
      core: [128.5, 40.5],
      groundConsole: [130.5, 42.5],
      airConsole: [126.5, 42.5],
      pad: { x: 128.5, y: 43.5, radius: 2 },
      turrets: [
        [130.5, 41.5],
        [126.5, 41.5],
        [130.5, 43.5],
        [126.5, 43.5],
      ],
    },
    {
      gate: { x: 128.5, y: 243.5, radius: 3 },
      core: [128.5, 247.5],
      groundConsole: [130.5, 245.5],
      airConsole: [126.5, 245.5],
      pad: { x: 128.5, y: 244.5, radius: 2 },
      turrets: [
        [130.5, 246.5],
        [126.5, 246.5],
        [130.5, 244.5],
        [126.5, 244.5],
      ],
    },
  ],
  lanes: [
    [
      [128.5, 42.5],
      [79.5, 47.5],
      [79.5, 240.5],
      [128.5, 245.5],
    ],
  ],
  // West-corridor neutrals snapped onto the main spawn-reachable shelf.
  turretSpots: [
    [100.5, 80.5],
    [92.5, 140.5],
    [92.5, 180.5],
    [100.5, 210.5],
  ],
  outpostSpots: [
    [90.5, 100.5],
    [110.5, 198.5],
  ],
  dummySpots: [
    [120.5, 60.5],
    [110.5, 90.5],
    [110.5, 200.5],
    [120.5, 230.5],
  ],
};

const ARENAS: ArenaSpec[] = [
  URBAN_JUNGLE,
  PROVING_GROUND,
  LA_CANTINA,
  BUG_HUNT,
  HOLLYWOOD_KEYS,
  VENICE_BEACH,
];

// --- Conversion ----------------------------------------------------------------

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Two surfaces this far apart (int8 units, 0.5 m) are two floors: the
 *  extractor's MULTI_THRESH. */
const FLOOR_GAP = 16;

/**
 * COVERED PITS. The extractor's ground (`walk_height`) is the LOWEST drawn floor
 * at a point, and a deck is any floor above it. That is right under a bridge,
 * where the road goes on beyond it. It is wrong over a pit roofed by a grate
 * flush with the floor around it — Conft's ring has fourteen, a -3.2 m pit under
 * a -2.0 m grate. The original's walker stands on the highest plate below it
 * (RE `terrain_surface_at` 0x00453ef0) and never leaves the grate. The sim's
 * ground is one height a POINT, and the pit's rim points carry the pit floor,
 * so every cell beside a pit sloped down into it — and a deck present at a
 * cell's corner point only, so a walker slid down that slope under the grate
 * and dropped into the pit.
 *
 * A pit is a 4-connected run of points where the first deck stands more than
 * FLOOR_GAP above the ground, every neighbour outside it has its ground within
 * FLOOR_GAP of that deck — nothing reaches the lower floor but the grate, and
 * the grate is level with the floor. There the ground takes the deck's height
 * and the deck goes; a ground wall edge touching such a point takes the deck's
 * bit, so the grate keeps the walls it had as a deck, none of the pit's.
 * Returns the points lifted.
 */
function coverPits(src: TerrainJson): number {
  const deck = src.layers?.[0];
  if (!deck || !deck.wallsV || !deck.wallsH || !src.rank0_wallsV || !src.rank0_wallsH) {
    throw new Error("coveredPits needs the per-deck dump (layers[0] walls, rank0_walls*)");
  }
  const [W, H] = src.size;
  const g = src.walk_height;
  const low = (r: number, c: number): boolean =>
    deck.mask[r][c] === "1" && g[r][c] < deck.heights[r][c] - FLOOR_GAP;
  const lifted = new Uint8Array(W * H);
  const seen = new Uint8Array(W * H);
  const steps: P[] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  let count = 0;
  for (let r0 = 0; r0 < H; r0++) {
    for (let c0 = 0; c0 < W; c0++) {
      if (seen[r0 * W + c0] === 1 || !low(r0, c0)) continue;
      const run: P[] = [[r0, c0]];
      seen[r0 * W + c0] = 1;
      let covered = true;
      for (let k = 0; k < run.length; k++) {
        const [r, c] = run[k];
        for (const [dr, dc] of steps) {
          const rr = r + dr;
          const cc = c + dc;
          if (rr < 0 || rr >= H || cc < 0 || cc >= W) {
            covered = false;
            continue;
          }
          if (low(rr, cc)) {
            if (seen[rr * W + cc] === 0) {
              seen[rr * W + cc] = 1;
              run.push([rr, cc]);
            }
          } else if (Math.abs(g[rr][cc] - deck.heights[r][c]) > FLOOR_GAP) {
            covered = false;
          }
        }
      }
      if (!covered) continue;
      for (const [r, c] of run) lifted[r * W + c] = 1;
      count += run.length;
    }
  }
  if (count === 0) return 0;
  const at = (r: number, c: number): boolean =>
    r >= 0 && r < H && c >= 0 && c < W && lifted[r * W + c] === 1;
  const mask: string[] = [];
  for (let r = 0; r < H; r++) {
    let m = "";
    for (let c = 0; c < W; c++) {
      if (at(r, c)) {
        g[r][c] = deck.heights[r][c];
        m += "0";
      } else m += deck.mask[r][c];
    }
    mask.push(m);
  }
  deck.mask = mask;
  // wallsV[r][c] runs down point column c + 1 from row r to r + 1; wallsH[r][c]
  // along point row r + 1 from column c to c + 1 (the dump's tile edges).
  const swap = (ground: string[], own: string[], ends: (r: number, c: number) => boolean) =>
    ground.map((row, r) => {
      let out = "";
      for (let c = 0; c < row.length; c++) out += ends(r, c) ? own[r][c] : row[c];
      return out;
    });
  src.rank0_wallsV = swap(
    src.rank0_wallsV,
    deck.wallsV,
    (r, c) => at(r, c + 1) || at(r + 1, c + 1),
  );
  src.rank0_wallsH = swap(
    src.rank0_wallsH,
    deck.wallsH,
    (r, c) => at(r + 1, c) || at(r + 1, c + 1),
  );
  return count;
}

/** World units a metre, and the dump's grid against the original's: one Til on x. */
const WU = 8192;
const DUMP_OFFSET_X = 16;
/** A plate counts as the deck's when it lies this close to the deck's height, m. */
const BRIDGEHEAD_EPS = 0.05;
/**
 * A cell beside true ground is a cliff's rim when its plate stands this far
 * over the sim's ground in it, m: the walker's slope gate over one cell
 * (AVATAR_WALKER_MAX_SLOPE in packages/sim/src/balance.ts), under which the
 * ground's slope there is a kerb the walker climbs and stays as it is.
 */
const RIM_MIN_DROP = 1.04;
/** A marked cell holds the deck's plate when one lies this close to its middle, m. */
const DECK_SEAT_REACH = 0.3;
/** Following one plate across a cell: the steps a cell side, and the most it may move a step, m. */
const PLATE_TRACK_STEPS = 16;
const PLATE_TRACK_JUMP = 0.2;
/** How far inside its cell a corner or an edge is asked for, in cells. */
const PLATE_INSET = 1 / 64;
/** Where a marked cell is asked for any plate at all, as [fy, fx]. */
const PHANTOM_PROBES: readonly (readonly [number, number])[] = [
  [0.5, 0.5],
  [0.25, 0.25],
  [0.25, 0.75],
  [0.75, 0.25],
  [0.75, 0.75],
];

/**
 * Bridgeheads (fcop-fidelity.md P17): seats a deck on the original's plates
 * and carries it onto the cells at its ends that the same plates cover.
 *
 * The dump marks a deck per POINT, where a second floor stands over the
 * ground, and the sim reads that mark per CELL, at the cell's low corner. A
 * bridge that leaves flush ground has no second floor at the bank's points --
 * there the ground IS the bridge -- so the cell between the bank and the first
 * marked point is left to the ground, which the dump gives as the lowest floor
 * at each point: it slopes from the bank into the trench, and a walker slides
 * down it under the deck that begins a metre on. And a marked cell's far
 * corners are points the dump did not mark, whose deck height is whatever it
 * held: Slim's southern bridge ended in a corner a metre up.
 *
 * The original has neither: its walker stands on the highest plate below it
 * (`terrain_surface_at` 0x00453ef0), and a plate has its own four corners. So,
 * per deck, lower decks first:
 *
 * 1. Seat. A marked cell with a plate near the deck at its middle takes that
 *    plate's height at each corner, where every marked cell around the corner
 *    that has such a plate agrees.
 *    A marked cell with no plate of the original's near the deck -- at its
 *    middle or at four points inside it, the water's plates counted -- is
 *    cleared: the dump's mark is a point's, and read at a cell's low corner
 *    it lays one cell of floor in the air past the deck's far edges.
 * 2. Carry. A cell beside a deck cell joins it when the original continues the
 *    deck's surface across their edge as one plate over the whole cell, that
 *    plate stands over the sim's ground somewhere in it, and its corners agree
 *    with the deck cells already there. The cell's free corners take the
 *    plate's heights -- which is how a raised ramp one cell wide, whose plate
 *    is the cell's only floor while the dump keeps its lower neighbours'
 *    ground at the shared points, becomes part of the deck it leads to.
 *
 * 3. Rims. A cell beside ground that is the original's own floor joins the
 *    deck too when the original continues that ground across their edge as
 *    one plate over the whole cell and the plate stands RIM_MIN_DROP over the
 *    sim's ground in it: a road's last cell before a drop, which the dump's
 *    lowest floor at the shared points turns into a slope into the drop. A
 *    rim ends its deck and carries it no further.
 * 4. Moved marks. A cleared mark stood for a deck over one of the cells
 *    around its point: one of them still unmarked, with a plate at the
 *    point's height over the whole cell and RIM_MIN_DROP over the sim's
 *    ground in it, takes the mark.
 *
 * A plate is given to one deck only, two plates over one cell to two decks.
 * Water plates are no floor (`dryPlatesOf`), a point that marked cells use
 * without a plate of their own keeps its height, and no deck point goes under
 * the ground. Returns the cells marked and the cells cleared.
 */
function coverBridgeheads(
  src: TerrainJson,
  stack: PlateStack,
  every: PlateStack,
): { carried: number; cleared: number } {
  const [W, H] = src.size;
  const g = src.walk_height;
  const bilinear = (h: number[][], r: number, c: number, fy: number, fx: number): number => {
    const top = h[r][c] + (h[r][c + 1] - h[r][c]) * fx;
    const bottom = h[r + 1][c] + (h[r + 1][c + 1] - h[r + 1][c]) * fx;
    return (top + (bottom - top) * fy) * HEIGHT_SCALE;
  };
  /** The original's plates at a point of cell (r, c), metres. */
  const platesAt = (r: number, c: number, fy: number, fx: number): number[] =>
    stack(Math.round((r + fy) * WU), Math.round((c + fx - DUMP_OFFSET_X) * WU)).map((p) => p / WU);
  /** The plate nearest `want` among `plates`, or NaN when none lies within `reach`. */
  const nearest = (plates: number[], want: number, reach: number): number => {
    let best = Number.NaN;
    for (const p of plates) {
      if (Math.abs(p - want) > reach) continue;
      if (Number.isNaN(best) || Math.abs(p - want) < Math.abs(best - want)) best = p;
    }
    return best;
  };
  /** Follows the plate at height `h` from one point of a cell to another; NaN when it ends. */
  const track = (
    r: number,
    c: number,
    fy0: number,
    fx0: number,
    h: number,
    fy1: number,
    fx1: number,
  ): number => {
    let at = h;
    for (let k = 1; k <= PLATE_TRACK_STEPS; k++) {
      const f = k / PLATE_TRACK_STEPS;
      at = nearest(
        platesAt(r, c, fy0 + (fy1 - fy0) * f, fx0 + (fx1 - fx0) * f),
        at,
        PLATE_TRACK_JUMP,
      );
      if (Number.isNaN(at)) return at;
    }
    return at;
  };
  const LO = PLATE_INSET;
  const HI = 1 - PLATE_INSET;
  /** A cell's corners as [point row offset, point column offset, fy, fx]. */
  const CORNERS: readonly (readonly [number, number, number, number])[] = [
    [0, 0, LO, LO],
    [0, 1, LO, HI],
    [1, 0, HI, LO],
    [1, 1, HI, HI],
  ];
  /**
   * The plate through (fy, fx) at `h`, as its heights at the cell's four
   * corners; null when it ends. A corner is asked for at two points inside the
   * cell and carried on to the corner itself along the plate's slope.
   */
  const cornersOf = (r: number, c: number, fy: number, fx: number, h: number): number[] | null => {
    const out: number[] = [];
    for (const [dr, dc, cy, cx] of CORNERS) {
      const near = track(r, c, fy, fx, h, cy, cx);
      if (Number.isNaN(near)) return null;
      const iy = cy + (dr === 0 ? 2 : -2) * PLATE_INSET;
      const ix = cx + (dc === 0 ? 2 : -2) * PLATE_INSET;
      const inner = nearest(platesAt(r, c, iy, ix), near, PLATE_TRACK_JUMP);
      if (Number.isNaN(inner)) return null;
      out.push(near + (near - inner) / 2);
    }
    return out;
  };
  // The plates carried so far, by cell: a plate joins one deck only.
  const taken = new Map<number, number[][]>();
  let count = 0;
  let cleared = 0;
  for (const deck of src.layers ?? []) {
    // The dump's own marks, before this pass moves any.
    const marked = deck.mask;
    const rows = deck.mask.map((row) => row.split(""));
    const on = (r: number, c: number): boolean =>
      r >= 0 && c >= 0 && r < H - 1 && c < W - 1 && rows[r][c] === "1";
    // The deck's plate in each marked cell, by its corners; null where the
    // mark stands over no such plate (the far side of a point-wide mark).
    const seat = new Map<number, number[] | null>();
    const seatOf = (r: number, c: number): number[] | null => {
      const key = r * W + c;
      const known = seat.get(key);
      if (known !== undefined) return known;
      const mid = nearest(
        platesAt(r, c, 0.5, 0.5),
        bilinear(deck.heights, r, c, 0.5, 0.5),
        DECK_SEAT_REACH,
      );
      const corners = Number.isNaN(mid) ? null : cornersOf(r, c, 0.5, 0.5, mid);
      seat.set(key, corners);
      return corners;
    };
    /** What the deck cells around point (pr, pc) make of it: their plates' height there, NaN when they differ or none has one. */
    const pointOf = (pr: number, pc: number): number => {
      let h = Number.NaN;
      for (let k = 0; k < CORNERS.length; k++) {
        const r = pr - CORNERS[k][0];
        const c = pc - CORNERS[k][1];
        if (!on(r, c)) continue;
        const corners = seatOf(r, c);
        if (!corners) continue;
        if (Number.isNaN(h)) h = corners[k];
        else if (Math.abs(h - corners[k]) > BRIDGEHEAD_EPS) return Number.NaN;
      }
      return h;
    };
    /** Whether a marked cell has point (pr, pc) for a corner. */
    const used = (pr: number, pc: number): boolean =>
      on(pr, pc) || on(pr - 1, pc) || on(pr, pc - 1) || on(pr - 1, pc - 1);
    const seatPoints = (): void => {
      for (let pr = 0; pr < H; pr++) {
        for (let pc = 0; pc < W; pc++) {
          const h = pointOf(pr, pc);
          if (!Number.isNaN(h))
            deck.heights[pr][pc] = Math.max(Math.round(h / HEIGHT_SCALE), g[pr][pc]);
        }
      }
    };
    seatPoints();
    // Clear (step 1). A marked cell over which the original has no plate at all near
    // the deck -- at its middle or at four points inside it, the water's
    // plates counted, since the dump lays a deck on the water -- is the far
    // side of a point-wide mark, a floor in the air one cell past the deck's
    // edge. It is no deck cell.
    /** Makes (r, c) a cell of the deck, on the plate with these corners. */
    const join = (r: number, c: number, corners: number[]): void => {
      rows[r][c] = "1";
      seat.set(r * W + c, corners);
      for (let k = 0; k < CORNERS.length; k++) {
        // Never under the ground: where the plate comes down to it, the
        // two meet at the ground's own quantum.
        const pr = r + CORNERS[k][0];
        const pc = c + CORNERS[k][1];
        deck.heights[pr][pc] = Math.max(Math.round(corners[k] / HEIGHT_SCALE), g[pr][pc]);
      }
      taken.set(r * W + c, [...(taken.get(r * W + c) ?? []), corners]);
    };
    // The cells carried in from the ground (a cliff's rim): they end a deck
    // and carry it no further.
    const rims = new Set<number>();
    const phantoms: [number, number, number][] = [];
    for (let r = 0; r < H - 1; r++) {
      for (let c = 0; c < W - 1; c++) {
        if (rows[r][c] !== "1" || seatOf(r, c)) continue;
        // The deck's height is known at the cell's marked corners only (its
        // low corner at least): a plate between those heights, or at the
        // deck's surface as its corners give it, is the deck's.
        let low = Number.POSITIVE_INFINITY;
        let high = Number.NEGATIVE_INFINITY;
        for (const [dr, dc] of CORNERS) {
          if (marked[r + dr]?.[c + dc] !== "1") continue;
          const h = deck.heights[r + dr][c + dc] * HEIGHT_SCALE;
          if (h < low) low = h;
          if (h > high) high = h;
        }
        let plated = false;
        for (const [fy, fx] of PHANTOM_PROBES) {
          const all = every(
            Math.round((r + fy) * WU),
            Math.round((c + fx - DUMP_OFFSET_X) * WU),
          ).map((p) => p / WU);
          if (
            all.some((p) => p >= low - DECK_SEAT_REACH && p <= high + DECK_SEAT_REACH) ||
            !Number.isNaN(nearest(all, bilinear(deck.heights, r, c, fy, fx), DECK_SEAT_REACH))
          ) {
            plated = true;
            break;
          }
        }
        if (plated) continue;
        phantoms.push([r, c, deck.heights[r][c] * HEIGHT_SCALE]);
      }
    }
    for (const [r, c] of phantoms) {
      rows[r][c] = "0";
      seat.delete(r * W + c);
      cleared++;
    }
    /** Whether the cell `carried` last answered for came in from the ground. */
    let fromGround = false;
    /** Whether the sim's ground in cell (r, c) is a plate of the original's, at its middle and at (fy, fx). */
    const grounded = (r: number, c: number, fy: number, fx: number): boolean =>
      !Number.isNaN(
        nearest(platesAt(r, c, 0.5, 0.5), bilinear(g, r, c, 0.5, 0.5), BRIDGEHEAD_EPS),
      ) &&
      !Number.isNaN(nearest(platesAt(r, c, fy, fx), bilinear(g, r, c, fy, fx), BRIDGEHEAD_EPS));
    // The neighbours a cell may join from: [row step, column step, and the
    // middle of the shared edge inside the cell].
    const SIDES: readonly (readonly [number, number, number, number])[] = [
      [-1, 0, LO, 0.5],
      [1, 0, HI, 0.5],
      [0, -1, 0.5, LO],
      [0, 1, 0.5, HI],
    ];
    /** The deck's plate over cell (r, c), carried in from a deck cell beside it; null when there is none. */
    const carried = (r: number, c: number): number[] | null => {
      for (const [dr, dc, fy, fx] of SIDES) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nc < 0 || nr >= H - 1 || nc >= W - 1) continue;
        // The far side of the shared edge, and the surface there: the deck's,
        // or the ground's where the ground is the original's own floor.
        const ey = dr < 0 ? HI : dr > 0 ? LO : 0.5;
        const ex = dc < 0 ? HI : dc > 0 ? LO : 0.5;
        let want: number;
        let reach = BRIDGEHEAD_EPS;
        if (on(nr, nc)) {
          if (rims.has(nr * W + nc) || !seatOf(nr, nc)) continue;
          want = bilinear(deck.heights, nr, nc, ey, ex);
        } else if (grounded(nr, nc, ey, ex)) {
          want = bilinear(g, nr, nc, ey, ex);
          reach = RIM_MIN_DROP;
        } else continue;
        const h = nearest(platesAt(r, c, fy, fx), want, BRIDGEHEAD_EPS);
        if (Number.isNaN(h)) continue;
        const corners = cornersOf(r, c, fy, fx, h);
        if (!corners) continue;
        // One plate over the whole cell, over the sim's ground somewhere in it.
        let above = false;
        let whole = true;
        for (const sy of [0.25, 0.75]) {
          for (const sx of [0.25, 0.75]) {
            const v = track(r, c, fy, fx, h, sy, sx);
            if (Number.isNaN(v)) whole = false;
            else if (v - bilinear(g, r, c, sy, sx) > reach) above = true;
          }
        }
        if (!whole || !above) continue;
        // Its corners must be the deck's where the deck already has them.
        let agrees = true;
        for (let k = 0; k < CORNERS.length; k++) {
          const pr = r + CORNERS[k][0];
          const pc = c + CORNERS[k][1];
          // A point that marked cells use without a plate of their own (a
          // deck the dump laid on the water) keeps the height it has.
          const have = used(pr, pc) ? pointOf(pr, pc) : Number.NaN;
          const held =
            Number.isNaN(have) && used(pr, pc) ? deck.heights[pr][pc] * HEIGHT_SCALE : have;
          if (!Number.isNaN(held) && Math.abs(held - corners[k]) > BRIDGEHEAD_EPS) agrees = false;
        }
        if (!agrees) continue;
        fromGround = reach === RIM_MIN_DROP;
        return corners;
      }
      return null;
    };
    // Outward from the deck's own cells until nothing more joins.
    let grew = true;
    while (grew) {
      grew = false;
      for (let r = 0; r < H - 1; r++) {
        for (let c = 0; c < W - 1; c++) {
          if (rows[r][c] === "1") continue;
          const corners = carried(r, c);
          if (!corners) continue;
          const others = taken.get(r * W + c) ?? [];
          if (others.some((o) => o.every((h, k) => Math.abs(h - corners[k]) <= BRIDGEHEAD_EPS))) {
            continue;
          }
          if (fromGround) rims.add(r * W + c);
          join(r, c, corners);
          count++;
          grew = true;
        }
      }
    }
    // A cleared mark was the point's, and the deck it stood for may lie over
    // any of the cells around that point: one of them still unmarked once the
    // deck has grown, with a plate at the point's height standing clear of the
    // sim's ground, is the cell the mark was for.
    for (const [r, c, at] of phantoms) {
      for (const [dr, dc] of CORNERS) {
        const nr = r - dr;
        const nc = c - dc;
        if (nr < 0 || nc < 0 || on(nr, nc)) continue;
        const mid = nearest(platesAt(nr, nc, 0.5, 0.5), at, DECK_SEAT_REACH);
        if (Number.isNaN(mid)) continue;
        const corners = cornersOf(nr, nc, 0.5, 0.5, mid);
        if (!corners) continue;
        // As a rim joins: one plate over the whole cell and a drop above the
        // sim's ground somewhere in it. It carries the deck no further.
        let above = false;
        let whole = true;
        for (const sy of [0.25, 0.75]) {
          for (const sx of [0.25, 0.75]) {
            const v = track(nr, nc, 0.5, 0.5, mid, sy, sx);
            if (Number.isNaN(v)) whole = false;
            else if (v - bilinear(g, nr, nc, sy, sx) > RIM_MIN_DROP) above = true;
          }
        }
        if (!whole || !above) continue;
        join(nr, nc, corners);
        count++;
      }
    }
    deck.mask = rows.map((row) => row.join(""));
  }
  return { carried: count, cleared };
}

/** The material byte of the original's water (Hk and Ovmp: surface code 1). */
const WATER_MATERIAL = 1;

/**
 * The container's plate stack without its water: a water plate lies over the
 * bed like a deck over the ground, and nothing stands on it (the sim's water
 * is `waterMask`, enrichArena.ts waterOf).
 */
function dryPlatesOf(container: Uint8Array): PlateStack {
  const plates = platesOf(container);
  return (x, z) =>
    plates(x, z)
      .filter((p) => (p.material & 0x7f) !== WATER_MATERIAL)
      .map((p) => p.h);
}

async function convertArena(spec: ArenaSpec, srcDir: string): Promise<number> {
  const srcPath = `${srcDir}/${spec.mission}_terrain.json`;
  const src = (await Bun.file(srcPath).json()) as TerrainJson;
  const pitPoints = spec.coveredPits ? coverPits(src) : 0;
  let heads = { carried: 0, cleared: 0 };
  if (spec.bridgeheads) {
    const container = new Uint8Array(
      readFileSync(join(srcDir, "..", "..", "fixtures", "missions", spec.mission)),
    );
    const every = platesOf(container);
    heads = coverBridgeheads(src, dryPlatesOf(container), (x, z) => every(x, z).map((p) => p.h));
  }

  const [SRC_W, SRC_H] = src.size;
  const wh = src.walk_height;
  if (wh.length !== SRC_H) throw new Error(`walk_height has ${wh.length} rows, expected ${SRC_H}`);
  for (let j = 0; j < SRC_H; j++) {
    if (wh[j].length !== SRC_W) throw new Error(`walk_height row ${j} has ${wh[j].length} cols`);
  }

  // Square target grid: pad the shorter axis up to the longer one (flat void
  // edge extruded — no artificial cliff). cellSize = 1 → world == indices.
  const SIZE = Math.max(SRC_W, SRC_H);
  const CELL = src.cellSize; // 1
  const EXTENT = (SIZE - 1) * CELL;

  // Heights: keep every real row/col, extrude the edge across the padding.
  // Values stay integer (no /HEIGHT_SCALE, no round).
  const heights: number[][] = [];
  for (let j = 0; j < SIZE; j++) {
    const srcRow = j < SRC_H ? wh[j] : wh[SRC_H - 1];
    const row: number[] = [];
    for (let i = 0; i < SIZE; i++) {
      row.push(i < SRC_W ? srcRow[i] : srcRow[SRC_W - 1]);
    }
    heights.push(row);
  }

  let minQ = Number.POSITIVE_INFINITY;
  let maxQ = Number.NEGATIVE_INFINITY;
  for (const row of heights)
    for (const q of row) {
      if (q < minQ) minQ = q;
      if (q > maxQ) maxQ = q;
    }

  // Walls: remap the private per-tile-edge bits onto the sim's per-grid-line
  // layout (map.ts). Private wallsV[r][c] sits between tile (r,c) and (r,c+1)
  // → sim line x=c+1 in cell row r; private wallsH[r][c] between (r,c) and
  // (r+1,c) → sim line y=r+1 in cell column c. Padding stays wall-free.
  const [TILE_W, TILE_H] = [SRC_W - 1, SRC_H - 1];
  const remapWalls = (
    srcV: string[],
    srcH: string[],
    what: string,
  ): {
    wallsV: string[];
    wallsH: string[];
    vBits: Uint8Array;
    hBits: Uint8Array;
    vCount: number;
    hCount: number;
  } => {
    if (srcV.length !== TILE_H || srcH.length !== TILE_H) {
      throw new Error(`${what} have ${srcV.length}/${srcH.length} rows, expected ${TILE_H}`);
    }
    const vBits = new Uint8Array(SIZE * SIZE);
    const hBits = new Uint8Array(SIZE * SIZE);
    let vCount = 0;
    let hCount = 0;
    for (let r = 0; r < TILE_H; r++) {
      if (srcV[r].length !== TILE_W || srcH[r].length !== TILE_W) {
        throw new Error(`${what} row ${r} has bad length`);
      }
      for (let c = 0; c < TILE_W; c++) {
        if (srcV[r][c] === "1") {
          vBits[r * SIZE + (c + 1)] = 1;
          vCount++;
        }
        if (srcH[r][c] === "1") {
          hBits[(r + 1) * SIZE + c] = 1;
          hCount++;
        }
      }
    }
    const outV: string[] = [];
    const outH: string[] = [];
    for (let j = 0; j < SIZE; j++) {
      let vRow = "";
      let hRow = "";
      for (let i = 0; i < SIZE; i++) {
        vRow += vBits[j * SIZE + i] === 1 ? "1" : "0";
        hRow += hBits[j * SIZE + i] === 1 ? "1" : "0";
      }
      outV.push(vRow);
      outH.push(hRow);
    }
    return { wallsV: outV, wallsH: outH, vBits, hBits, vCount, hCount };
  };

  // WHICH LATTICE BECOMES THE GROUND LATTICE
  // The extractor's top-level wallsV/H is the UNION over every deck, which is
  // what a single-storey arena wants: it has no decks to attribute walls to, and
  // emitting anything else would move four committed arenas' wall pins.
  //
  // A `layered` arena takes `rank0_walls*` instead — the walls that stand on the
  // ground deck — and carries each deck's own lattice alongside its heights. That
  // is the whole point of #29: on la-cantina 632 of the union's bits belong to an
  // upper deck, and charging them to the road underneath is what turned the
  // original's bridges into walls across the road.
  //
  // Union(ranks) == top-level holds exactly on all 15 missions, so nothing is
  // lost in the split — a wall that separates two decks belongs to both, and the
  // extractor's 16 orphan edges are attributed to rank 0 (see the RE repo's
  // docs/findings/README.md).
  const useRank0 = spec.layered === true && src.rank0_wallsV !== undefined;
  const ground = useRank0
    ? remapWalls(src.rank0_wallsV as string[], src.rank0_wallsH as string[], "rank0 walls")
    : remapWalls(src.wallsV, src.wallsH, "walls");
  const {
    wallsV,
    wallsH,
    vBits: wallsVBits,
    hBits: wallsHBits,
    vCount: wallVCount,
    hCount: wallHCount,
  } = ground;

  // Stage 1 has no water: all-'0' mask, waterLevel below the terrain floor so
  // isWater() is false everywhere regardless.
  const WATER_LEVEL = -10; // int8 floor is -128 * 1/32 = -4 m
  const water: string[] = [];
  for (let j = 0; j < SIZE; j++) water.push("0".repeat(SIZE));

  // Extra decks (layered arenas only): pad each layer to the square grid like
  // the base heights — extrude the edge for heights, but the presence mask is
  // '0' in the padding (no deck) so no phantom decks appear off the real region.
  // Each deck also carries its OWN wall lattice, so collision on a bridge uses
  // the bridge's parapets and collision on the road beneath does not.
  const layers: {
    heights: number[][];
    mask: string[];
    wallsV?: string[];
    wallsH?: string[];
  }[] = [];
  if (spec.layered && src.layers) {
    for (let L = 0; L < src.layers.length; L++) {
      const src_L = src.layers[L];
      const lh: number[][] = [];
      const lm: string[] = [];
      for (let j = 0; j < SIZE; j++) {
        const realRow = j < SRC_H;
        const hSrc = realRow ? src_L.heights[j] : src_L.heights[SRC_H - 1];
        const mSrc = realRow ? src_L.mask[j] : null;
        const hRow: number[] = [];
        let mRow = "";
        for (let i = 0; i < SIZE; i++) {
          hRow.push(i < SRC_W ? hSrc[i] : hSrc[SRC_W - 1]);
          mRow += mSrc && i < SRC_W ? mSrc[i] : "0";
        }
        lh.push(hRow);
        lm.push(mRow);
      }
      const lw =
        src_L.wallsV !== undefined && src_L.wallsH !== undefined
          ? remapWalls(src_L.wallsV, src_L.wallsH, `layer ${L + 1} walls`)
          : undefined;
      layers.push({
        heights: lh,
        mask: lm,
        ...(lw ? { wallsV: lw.wallsV, wallsH: lw.wallsH } : {}),
      });
    }
  }

  const mapJson = {
    id: spec.id,
    size: SIZE,
    cellSize: CELL,
    heights,
    water,
    waterLevel: WATER_LEVEL,
    wallsV,
    wallsH,
    ...(layers.length > 0 ? { layers } : {}),
    spawns: spec.spawns,
    basePlots: spec.basePlots,
    bases: spec.bases,
    lanes: spec.lanes,
    turretSpots: spec.turretSpots,
    outpostSpots: spec.outpostSpots,
    dummySpots: spec.dummySpots,
  };

  const out = new URL(`../../packages/sim/maps/${spec.id}.json`, import.meta.url);
  await Bun.write(out, `${JSON.stringify(mapJson)}\n`);

  // --- sanity report (mirrors genDistrict01.ts; catches bad authoring before
  // commit). Uses a bilinear sampler matching sampleHeight() so lane checks
  // agree with the playability test exactly. ---
  function sample(x: number, y: number): number {
    const max = SIZE - 1;
    const gx = clamp(x / CELL, 0, max);
    const gy = clamp(y / CELL, 0, max);
    let i0 = Math.floor(gx);
    let j0 = Math.floor(gy);
    if (i0 > max - 1) i0 = max - 1;
    if (j0 > max - 1) j0 = max - 1;
    const fx = gx - i0;
    const fy = gy - j0;
    const h00 = heights[j0][i0];
    const h10 = heights[j0][i0 + 1];
    const h01 = heights[j0 + 1][i0];
    const h11 = heights[j0 + 1][i0 + 1];
    const h0 = h00 + (h10 - h00) * fx;
    const h1 = h01 + (h11 - h01) * fx;
    return (h0 + (h1 - h0) * fy) * HEIGHT_SCALE;
  }

  let problems = 0;
  const inBounds = (x: number, y: number) => x >= 0 && x <= EXTENT && y >= 0 && y <= EXTENT;
  const flag = (msg: string) => {
    console.error(`  ✗ ${msg}`);
    problems++;
  };

  for (const s of spec.spawns)
    if (!inBounds(s.x, s.y)) flag(`spawn out of bounds (${s.x}, ${s.y})`);
  for (const [name, list] of [
    ["turret", spec.turretSpots],
    ["outpost", spec.outpostSpots],
    ["dummy", spec.dummySpots],
  ] as const) {
    for (const [x, y] of list) {
      if (!inBounds(x, y)) flag(`${name} spot out of bounds (${x}, ${y})`);
      if (sample(x, y) < WATER_LEVEL) flag(`${name} spot under water (${x}, ${y})`);
    }
  }
  for (let team = 0; team < 2; team++) {
    const base = spec.bases[team];
    const plotC = spec.basePlots[team];
    const pts: P[] = [
      [base.gate.x, base.gate.y],
      base.core,
      base.groundConsole,
      base.airConsole,
      [base.pad.x, base.pad.y],
      ...base.turrets,
    ];
    for (const [x, y] of pts) {
      if (!inBounds(x, y)) flag(`base ${team} structure out of bounds (${x}, ${y})`);
      if (Math.hypot(x - plotC.x, y - plotC.y) > plotC.radius) {
        flag(`base ${team} structure off plot (${x}, ${y})`);
      }
      if (Math.abs(sample(x, y) - sample(plotC.x, plotC.y)) > 0.2) {
        flag(`base ${team} structure not flat (${x}, ${y}) h=${sample(x, y).toFixed(3)}`);
      }
    }
  }
  // Mirrors collision.ts crossesWallX/Y so lane checks agree with the sim.
  const crossesV = (x0: number, x1: number, y: number): boolean => {
    const g0 = Math.floor(x0 / CELL);
    const g1 = Math.floor(x1 / CELL);
    if (g0 === g1) return false;
    const line = Math.max(g0, g1);
    const row = clamp(Math.floor(y / CELL), 0, SIZE - 2);
    return wallsVBits[row * SIZE + line] === 1;
  };
  const crossesH = (x: number, y0: number, y1: number): boolean => {
    const g0 = Math.floor(y0 / CELL);
    const g1 = Math.floor(y1 / CELL);
    if (g0 === g1) return false;
    const line = Math.max(g0, g1);
    const col = clamp(Math.floor(x / CELL), 0, SIZE - 2);
    return wallsHBits[line * SIZE + col] === 1;
  };

  for (const lane of spec.lanes) {
    if (lane.length < 2) flag("lane with fewer than 2 waypoints");
    for (const [x, y] of lane)
      if (!inBounds(x, y)) flag(`lane waypoint out of bounds (${x}, ${y})`);
    for (let k = 0; k < lane.length - 1; k++) {
      const [ax, ay] = lane[k];
      const [bx, by] = lane[k + 1];
      const segLen = Math.hypot(bx - ax, by - ay);
      // Slope check: 1 m sampling — must match the playability tests exactly.
      // UPHILL only, like the avatar stepper and like the sim's worstUphillRise:
      // a descent is a fall the walker survives, not a wall. This used to take
      // Math.abs and so flagged every drop as "too steep", disagreeing with the
      // stage-2 report and the arena tests about what the word means.
      const steps = Math.ceil(segLen);
      let prevH = sample(ax, ay);
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const cx = ax + (bx - ax) * t;
        const cy = ay + (by - ay) * t;
        const hh = sample(cx, cy);
        const slope = (hh - prevH) / (segLen / steps);
        if (slope >= AVATAR_WALKER_MAX_SLOPE) {
          flag(
            `lane too steep near (${cx.toFixed(0)}, ${cy.toFixed(0)}) slope=${slope.toFixed(3)}`,
          );
        }
        prevH = hh;
      }
      // Wall check: sub-cell sampling (0.25 m ≪ cellSize) so every grid-line
      // crossing along the segment is seen exactly once per axis.
      const wallSteps = Math.ceil(segLen * 4);
      let px = ax;
      let py = ay;
      for (let s = 1; s <= wallSteps; s++) {
        const t = s / wallSteps;
        const cx = ax + (bx - ax) * t;
        const cy = ay + (by - ay) * t;
        if (crossesV(px, cx, py) || crossesH(cx, py, cy)) {
          flag(`lane crosses a wall near (${cx.toFixed(1)}, ${cy.toFixed(1)})`);
        }
        px = cx;
        py = cy;
      }
    }
  }

  console.log(
    `${spec.id}: ${src.container} ${SRC_W}×${SRC_H} → square ${SIZE}×${SIZE} (${EXTENT} m)`,
  );
  console.log(
    `  height range: int [${minQ}, ${maxQ}] = [${(minQ * HEIGHT_SCALE).toFixed(3)}, ${(maxQ * HEIGHT_SCALE).toFixed(3)}] m`,
  );
  console.log(`  walls: ${wallVCount} vertical + ${wallHCount} horizontal segments`);
  if (spec.coveredPits) console.log(`  covered pits: ${pitPoints} points lifted onto their grates`);
  if (spec.bridgeheads) {
    console.log(
      `  bridgeheads: ${heads.carried} cells carried onto their decks, ${heads.cleared} cleared off them`,
    );
  }
  const s0 = spec.spawns[0];
  const s1 = spec.spawns[1];
  console.log(
    `  spawn heights: ${sample(s0.x, s0.y).toFixed(3)} @(${s0.x},${s0.y})  ${sample(s1.x, s1.y).toFixed(3)} @(${s1.x},${s1.y})`,
  );
  console.log(
    problems === 0
      ? `  wrote ${spec.id}.json — all sanity checks passed`
      : `  wrote ${spec.id}.json with ${problems} PROBLEM(S) — fix before commit`,
  );
  return problems;
}

const positional = process.argv
  .slice(2)
  .filter(
    (a, i, all) => !a.startsWith("--") && all[i - 1] !== "--re-repo" && all[i - 1] !== "--re",
  );
const which = positional[0] ?? "all";
const srcDir = positional[1] ?? join(requireReRepo(), "extracted", "heightmaps");
const selected = which === "all" ? ARENAS : ARENAS.filter((a) => a.id === which);
if (selected.length === 0) {
  console.error(`unknown arena "${which}" — known: ${ARENAS.map((a) => a.id).join(", ")}, all`);
  process.exit(1);
}
let totalProblems = 0;
for (const spec of selected) totalProblems += await convertArena(spec, srcDir);
if (totalProblems > 0) process.exit(1);
