// The loading screen's key legend (input/keyLegend.ts): which key carries
// which action, for the presets and for a table of the player's own.

import { describe, expect, test } from "bun:test";
import { DEVICE_JOYSTICK, DEVICE_KEYBOARD, presetTable } from "../src/input/bindings";
import { ACTION_MENU, ACTION_TRANSFORM, keyLegend, type Legend } from "../src/input/keyLegend";

const keyOf = (l: Legend, label: string) =>
  [...l.main, ...l.arrows, ...l.keypad].flatMap((r) => r.keys).find((k) => k.label === label);

describe("the key legend", () => {
  test("the WASD preset: every slot on its key, as the keyboard has them", () => {
    const l = keyLegend(presetTable(0, 3));
    expect(
      l.main.map((r) =>
        r.keys
          .filter((k) => !k.blank)
          .map((k) => k.label)
          .join(""),
      ),
    ).toEqual(["Esc", "QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM", "Space"]);
    // Staggered as a keyboard is: A a quarter of a key right of Q, Z half a
    // key further (the blank Tab, Caps and Shift are 1.5, 1.75 and 2.25 wide).
    expect(l.main.slice(1, 4).map((r) => [r.indent, r.keys[0].blank, r.keys[0].width])).toEqual([
      [0, true, 1.5],
      [0, true, 1.75],
      [0, true, 2.25],
    ]);
    expect(keyOf(l, "W")?.actions).toEqual([0]);
    expect(keyOf(l, "Space")?.actions).toEqual([7]);
    expect(keyOf(l, "J")?.actions).toEqual([4]);
    expect(keyOf(l, "G")?.actions).toEqual([]);
    expect(["J", "K", "L"].map((k) => keyOf(l, k)?.fire)).toEqual([true, true, true]);
    expect(keyOf(l, "F")?.fire).toBe(false);
    // The two fixed keys.
    expect(keyOf(l, "T")?.actions).toEqual([ACTION_TRANSFORM]);
    expect(keyOf(l, "Esc")?.actions).toEqual([ACTION_MENU]);
    const named = l.main.flatMap((r) => r.keys).flatMap((k) => k.actions);
    expect(new Set(named).size).toBe(16);
    expect(l.keypad).toEqual([]);
    expect(l.arrows).toEqual([]);
    expect(l.others).toEqual([]);
    expect(l.pad).toEqual([]);
  });

  test("the original's keyboard preset brings the keypad and its modifiers", () => {
    const l = keyLegend(presetTable(0, 0));
    expect(l.keypad).toHaveLength(4);
    expect(keyOf(l, "8")?.actions).toEqual([0]);
    expect(keyOf(l, "0")?.actions).toEqual([13]);
    expect(keyOf(l, "Ctrl")?.blank).toBe(false);
    expect(keyOf(l, "Alt")?.fire).toBe(true);
    expect(keyOf(l, "Tab")?.actions).toEqual([9]);
    expect(l.main.flatMap((r) => r.keys).filter((k) => k.label === "Shift" && !k.blank)).toEqual(
      [],
    );
  });

  test("a gamepad preset is a list of its controls and draws no keyboard", () => {
    const l = keyLegend(presetTable(0, 1));
    expect(l.main).toEqual([]);
    expect(l.pad).toHaveLength(14);
    expect(l.pad[0]).toMatchObject({ label: "Up", code: 0x14, actions: [0] });
  });

  test("a table of the player's own: T bound is no transform key, an odd key is listed", () => {
    const table = presetTable(0, 3);
    table[4] = { device: DEVICE_KEYBOARD, code: 0x54 }; // Gun: T
    table[8] = { device: DEVICE_KEYBOARD, code: 0x74 }; // Map: F5
    table[9] = { device: DEVICE_JOYSTICK, code: 3 }; // Camera: Button3
    table[1] = { device: DEVICE_KEYBOARD, code: 0x57 }; // Back on W too
    const l = keyLegend(table);
    expect(keyOf(l, "T")?.actions).toEqual([4]);
    expect(keyOf(l, "W")?.actions).toEqual([0, 1]);
    expect(l.others.map((k) => [k.label, k.actions])).toEqual([["F5", [8]]]);
    expect(l.pad.map((k) => [k.label, k.actions])).toEqual([["Button3", [9]]]);
  });
});
