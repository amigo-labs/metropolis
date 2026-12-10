// The front end's own additions over the original (ui.md "The pickers"): a
// panel fired without the pointer, the arrow keys' walk over the buttons, the
// loadout bars, and the WASD preset. Pure parts only.

import { describe, expect, test } from "bun:test";
import { bindingName, PRESET_NAMES, PRESETS, presetTable, SLOT_COUNT } from "../src/input/bindings";
import { nearestInDirection } from "../src/menu";
import {
  activate,
  createScreen,
  enterSet,
  newGameConfig,
  SND_CLICK,
  SND_DIFFICULTY,
  SND_LOADOUT,
  SND_REFUSED,
  SND_START,
} from "../src/menu/frontend/model";
import { barPercent } from "../src/menu/frontend/Panels";

describe("activate: a panel fired by the keyboard or an HTML picker", () => {
  test("START answers as a click on it does", () => {
    const s = createScreen(newGameConfig());
    const r = activate(s, "main", 11);
    expect(r.sounds).toEqual([SND_CLICK, SND_START]);
    expect(r.actions).toEqual(["start"]);
  });

  test("an arena row becomes the pick; Bug Hunt stays locked on a new game", () => {
    const s = createScreen(newGameConfig());
    expect(activate(s, "radio", 4).redraw).toBe(true);
    expect(s.config.pick0).toBe(4);
    const locked = activate(s, "radio", 5);
    expect(locked.sounds).toEqual([]);
    expect(s.config.pick0).toBe(4);
  });

  test("the loadout and difficulty step through the model's own rules", () => {
    const s = createScreen(newGameConfig());
    expect(activate(s, "left", 0).sounds).toEqual([SND_CLICK, SND_LOADOUT]);
    expect(s.config.loadout[0][0]).toBe(1);
    expect(activate(s, "left", 3).sounds).toEqual([SND_CLICK, SND_LOADOUT]);
    expect(s.config.loadout[0][0]).toBe(0);
    expect(activate(s, "left", 6).sounds).toEqual([SND_CLICK, SND_DIFFICULTY]);
    expect(s.config.difficulty[0]).toBe(0);
  });

  test("the level cannot pass the level the arena has been played up to", () => {
    const s = createScreen(newGameConfig());
    expect(activate(s, "right", 0).redraw).toBe(false);
    s.config.paLevel[s.config.pick0] = 3;
    activate(s, "right", 0);
    expect(s.config.subpick[s.config.pick0]).toBe(1);
  });

  test("BRIEFING is disabled in Precinct Assault and an unknown panel is nothing", () => {
    const s = createScreen(newGameConfig());
    expect(activate(s, "main", 10)).toEqual({ sounds: [], actions: [], redraw: false });
    expect(activate(s, "main", 99)).toEqual({ sounds: [], actions: [], redraw: false });
  });

  test("a joiner's arena press is refused; the peer's column does not answer", () => {
    const s = createScreen(newGameConfig());
    enterSet(s, "net_pa", { hosting: false, peer: "x", extraWeapons: 0 });
    expect(activate(s, "radio", 2).sounds).toEqual([SND_REFUSED]);
    expect(s.config.pick0).toBe(1);
    expect(activate(s, "left", 0).sounds).toEqual([]); // the host's column
    expect(activate(s, "right", 0).actions).toEqual(["net_loadout"]);
  });

  test("a ready side takes its ready back first", () => {
    const s = createScreen(newGameConfig());
    enterSet(s, "net_pa", { hosting: true, peer: "x", extraWeapons: 0 });
    s.ready[0] = true;
    const r = activate(s, "left", 0);
    expect(s.ready[0]).toBe(false);
    expect(r.actions).toEqual(["unready", "net_loadout"]);
  });
});

describe("the arrow keys' walk", () => {
  const box = (x: number, y: number) => ({ left: x, top: y, right: x + 100, bottom: y + 20 });
  // A column of three at x 0, one button to its right.
  const others = [box(0, 30), box(0, 60), box(300, 5)];

  test("down takes the next button of the column, not the nearer-looking one beside it", () => {
    expect(nearestInDirection(box(0, 0), others, 0, 1)).toBe(0);
  });
  test("right jumps to the other column; up from the top finds nothing", () => {
    expect(nearestInDirection(box(0, 0), others, 1, 0)).toBe(2);
    expect(nearestInDirection(box(0, 0), others, 0, -1)).toBe(-1);
  });
});

describe("the loadout bars", () => {
  test("a log scale against the catalogue's largest, never an empty bar for a real value", () => {
    expect(barPercent(0, 10)).toBe(0);
    expect(barPercent(10, 10)).toBe(100);
    expect(barPercent(1, 1000)).toBeGreaterThanOrEqual(4);
    expect(barPercent(5, 10)).toBeGreaterThan(barPercent(2, 10));
  });
});

describe("the WASD preset (Metropolis' own, the fourth)", () => {
  test("named, the same for both players, one key a slot and no keypad", () => {
    expect(PRESET_NAMES[3]).toBe("Keyboard (WASD)");
    expect(PRESETS[0]).toHaveLength(4);
    expect(PRESETS[1][3]).toEqual(PRESETS[0][3]);
    const names = presetTable(0, 3).map(bindingName);
    expect(names).toHaveLength(SLOT_COUNT);
    expect(new Set(names).size).toBe(SLOT_COUNT);
    expect(names.slice(0, 4)).toEqual(["W", "S", "D", "A"]);
    for (const n of names) expect(n).not.toMatch(/NumPad|^[+*]$/);
  });

  test("the left hand drives, the right hand fires, and no key is a modifier", () => {
    // Owner's decision 2026-12-10: Ctrl + W / S / D and Ctrl + Tab are the
    // browser's, so no slot sits on Ctrl, Alt, Shift or Tab.
    const names = presetTable(0, 3).map(bindingName);
    expect(names).toEqual([
      "W", // Move Forward
      "S", // Move Backward
      "D", // Turn Right
      "A", // Turn Left
      "J", // Gun Weapon
      "F", // Action Key
      "L", // Special Weapon
      "Space", // Jump
      "M", // Map Key
      "C", // Camera Key
      "Q", // Jink Left
      "E", // Jink Right
      "K", // Heavy Weapon
      "R", // Change Target
    ]);
  });
});
