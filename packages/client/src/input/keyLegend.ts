// The loading screen's key legend (ui.md "Animations"): a table of bindings
// laid out as the keys sit on a keyboard, each bound key carrying what it
// does, and the joystick's bindings as a list beside it. Pure, for `bun test`;
// frontend/KeyLegend.tsx draws it.

import {
  type Binding,
  bindingName,
  DEVICE_JOYSTICK,
  DEVICE_KEYBOARD,
  SLOT_ROW_ORDER,
} from "./bindings";

/** What a key does besides the fourteen slots: the two fixed keys. */
export const ACTION_TRANSFORM = 14;
export const ACTION_MENU = 15;
/** The weapons' slots (Gun, Special, Heavy): drawn in the highlight colour. */
const FIRE_SLOTS: readonly number[] = [4, 6, 12];

/** One key of the picture. */
export interface LegendKey {
  /** The cap's lettering. */
  readonly label: string;
  /** Its virtual key, or its joystick control. */
  readonly code: number;
  /** Its width in keys. */
  readonly width: number;
  /** The slots it presses (0..13) and the fixed actions; empty when unbound. */
  readonly actions: readonly number[];
  readonly fire: boolean;
  /** An unbound modifier or gap: room is kept, nothing is drawn. */
  readonly blank: boolean;
}

/** A row of keys, shifted right by `indent` keys as a keyboard staggers them. */
export interface LegendRow {
  readonly indent: number;
  readonly keys: readonly LegendKey[];
}

export interface Legend {
  /** The letter block with Escape above it; empty without a keyboard binding. */
  readonly main: readonly LegendRow[];
  /** The arrow keys, when one is bound. */
  readonly arrows: readonly LegendRow[];
  /** The numeric keypad, when one of its keys is bound. */
  readonly keypad: readonly LegendRow[];
  /** Bound keys that are in none of the blocks. */
  readonly others: readonly LegendKey[];
  /** The joystick's controls, in the controls screen's order. */
  readonly pad: readonly LegendKey[];
}

// [virtual key, lettering, width in keys, drawn only when bound]
type Cap = readonly [vk: number, label: string, width?: number, quiet?: boolean];

const letters = (s: string): Cap[] => [...s].map((c) => [c.charCodeAt(0), c] as const);

const MAIN: readonly (readonly [indent: number, caps: readonly Cap[]])[] = [
  [0, [[0x1b, "Esc", 1.5]]],
  [0, [[0x09, "Tab", 1.5, true], ...letters("QWERTYUIOP")]],
  [0, [[0x14, "Caps", 1.75, true], ...letters("ASDFGHJKL")]],
  [0, [[0xa0, "Shift", 2.25, true], ...letters("ZXCVBNM"), [0xa1, "Shift", 2.25, true]]],
  [
    0,
    [
      [0x11, "Ctrl", 1.5, true],
      [-1, "", 1, true],
      [0x12, "Alt", 1.5, true],
      [0x20, "Space", 5.5],
    ],
  ],
];
const ARROWS: readonly (readonly [number, readonly Cap[]])[] = [
  [1, [[0x26, "↑"]]],
  [
    0,
    [
      [0x25, "←"],
      [0x28, "↓"],
      [0x27, "→"],
    ],
  ],
];
const KEYPAD: readonly (readonly [number, readonly Cap[]])[] = [
  [
    0,
    [
      [0x67, "7"],
      [0x68, "8"],
      [0x69, "9"],
    ],
  ],
  [
    0,
    [
      [0x64, "4"],
      [0x65, "5"],
      [0x66, "6"],
    ],
  ],
  [
    0,
    [
      [0x61, "1"],
      [0x62, "2"],
      [0x63, "3"],
    ],
  ],
  [0, [[0x60, "0", 2]]],
];

/** The virtual key the fixed transform key presses. */
const TRANSFORM_VK = 0x54;

/** What each bound code does, in the controls screen's order of the slots. */
function actionsByCode(table: readonly Binding[], device: number): Map<number, number[]> {
  const by = new Map<number, number[]>();
  for (const slot of SLOT_ROW_ORDER) {
    const b = table[slot];
    if (!b || b.device !== device) continue;
    const list = by.get(b.code);
    if (list) list.push(slot);
    else by.set(b.code, [slot]);
  }
  return by;
}

function blockOf(
  block: readonly (readonly [number, readonly Cap[]])[],
  keys: Map<number, number[]>,
  seen: Set<number>,
): LegendRow[] {
  return block.map(([indent, caps]) => ({
    indent,
    keys: caps.map(([vk, label, width = 1, quiet = false]) => {
      const actions = keys.get(vk) ?? [];
      seen.add(vk);
      return {
        label,
        code: vk,
        width,
        actions,
        fire: actions.some((a) => FIRE_SLOTS.includes(a)),
        blank: quiet && actions.length === 0,
      };
    }),
  }));
}

const bound = (rows: readonly LegendRow[]): boolean =>
  rows.some((r) => r.keys.some((k) => k.actions.length > 0));

/** The legend of one player's table. */
export function keyLegend(table: readonly Binding[]): Legend {
  const keys = actionsByCode(table, DEVICE_KEYBOARD);
  const anyKey = keys.size > 0;
  if (anyKey) {
    // The fixed keys: Escape always, T while no slot holds it (keyboard.ts
    // TRANSFORM_KEY).
    keys.set(0x1b, [...(keys.get(0x1b) ?? []), ACTION_MENU]);
    if (!keys.has(TRANSFORM_VK)) keys.set(TRANSFORM_VK, [ACTION_TRANSFORM]);
  }
  // Ctrl and Alt are one key each in a binding; either Shift has its own.
  const seen = new Set<number>();
  const main = anyKey ? blockOf(MAIN, keys, seen) : [];
  const arrows = blockOf(ARROWS, keys, seen);
  const keypad = blockOf(KEYPAD, keys, seen);
  const others: LegendKey[] = [];
  for (const [vk, actions] of keys) {
    if (seen.has(vk)) continue;
    others.push({
      label: bindingName({ device: DEVICE_KEYBOARD, code: vk }),
      code: vk,
      width: 1,
      actions,
      fire: actions.some((a) => FIRE_SLOTS.includes(a)),
      blank: false,
    });
  }
  const pad: LegendKey[] = [];
  for (const [code, actions] of actionsByCode(table, DEVICE_JOYSTICK)) {
    pad.push({
      label: bindingName({ device: DEVICE_JOYSTICK, code }),
      code,
      width: 1,
      actions,
      fire: actions.some((a) => FIRE_SLOTS.includes(a)),
      blank: false,
    });
  }
  return {
    main,
    arrows: bound(arrows) ? arrows : [],
    keypad: bound(keypad) ? keypad : [],
    others,
    pad,
  };
}
