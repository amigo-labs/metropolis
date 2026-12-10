// The on-screen controls' pure half (the owner's word of 2026-12-10 brings
// touch back, input.spec.md §7): what a thumb on the stick and the buttons
// mean in the original's button word. The controls are the original's --
// digital and tank-style -- so the stick is four buttons, not an analogue
// axis: forward, back and the two turn buttons, any two of them at once.
// No DOM here; input/touch.ts draws and listens.

import {
  BTN_ACTION,
  BTN_BACK,
  BTN_CHANGE_TARGET,
  BTN_FORWARD,
  BTN_GUN,
  BTN_HEAVY,
  BTN_JINK_LEFT,
  BTN_JINK_RIGHT,
  BTN_JUMP,
  BTN_SPECIAL,
  BTN_TURN_LEFT,
  BTN_TURN_RIGHT,
  TRANSFORM_CHORD,
} from "@metropolis/sim";
import type { MessageKey } from "../i18n/messages";

/** The stick's dead zone, as a fraction of its radius. */
export const STICK_DEAD = 0.3;
/**
 * How much of the push an axis needs to count: sin 22.5 degrees, so each of
 * the eight directions gets an equal 45-degree slice.
 */
const AXIS_SHARE = 0.3827;

/** The thumb's offset from the stick's centre (CSS pixels, y down) as buttons. */
export function stickButtons(dx: number, dy: number, radius: number): number {
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len < radius * STICK_DEAD) return 0;
  const min = len * AXIS_SHARE;
  let bits = 0;
  if (dy < -min) bits |= BTN_FORWARD;
  else if (dy > min) bits |= BTN_BACK;
  if (dx > min) bits |= BTN_TURN_RIGHT;
  else if (dx < -min) bits |= BTN_TURN_LEFT;
  return bits;
}

/** What a button outside the button word does: the client's own keys. */
export type TouchTap = "map" | "camera" | "menu";

export interface TouchButtonSpec {
  readonly id: string;
  /** The key legend's name for it (i18n keys.N). */
  readonly label: MessageKey;
  /** The bits it holds down; 0 for a tap. */
  readonly bits: number;
  readonly tap?: TouchTap;
  /** Where it sits, in layout units (touch.css --tu): its size and its distance from two edges. */
  readonly size: number;
  /** "centre": `x` is the offset of its left edge from the middle. */
  readonly side: "left" | "right" | "centre";
  readonly x: number;
  readonly from: "bottom" | "top";
  readonly y: number;
}

/**
 * The buttons. Right thumb: the gun under it, the other weapons and the jump
 * around it, target and transform above. Left hand: the stick (touch.ts) with
 * the two jink buttons over it. The middle of the top edge, clear of the
 * HUD's corners: camera, map and the menu.
 */
export const TOUCH_BUTTONS: readonly TouchButtonSpec[] = [
  {
    id: "gun",
    label: "keys.4",
    bits: BTN_GUN,
    size: 21,
    side: "right",
    x: 6,
    from: "bottom",
    y: 7,
  },
  {
    id: "heavy",
    label: "keys.12",
    bits: BTN_HEAVY,
    size: 15,
    side: "right",
    x: 29,
    from: "bottom",
    y: 4,
  },
  {
    id: "special",
    label: "keys.6",
    bits: BTN_SPECIAL,
    size: 15,
    side: "right",
    x: 29,
    from: "bottom",
    y: 21,
  },
  {
    id: "jump",
    label: "keys.7",
    bits: BTN_JUMP,
    size: 15,
    side: "right",
    x: 9,
    from: "bottom",
    y: 30,
  },
  {
    id: "action",
    label: "keys.5",
    bits: BTN_ACTION,
    size: 12,
    side: "right",
    x: 46,
    from: "bottom",
    y: 4,
  },
  {
    id: "target",
    label: "keys.13",
    bits: BTN_CHANGE_TARGET,
    size: 12,
    side: "right",
    x: 26,
    from: "bottom",
    y: 38,
  },
  {
    id: "transform",
    label: "keys.14",
    bits: TRANSFORM_CHORD,
    size: 12,
    side: "right",
    x: 46,
    from: "bottom",
    y: 18,
  },
  {
    id: "jink-left",
    label: "keys.10",
    bits: BTN_JINK_LEFT,
    size: 12,
    side: "left",
    x: 9,
    from: "bottom",
    y: 54,
  },
  {
    id: "jink-right",
    label: "keys.11",
    bits: BTN_JINK_RIGHT,
    size: 12,
    side: "left",
    x: 34,
    from: "bottom",
    y: 54,
  },
  {
    id: "menu",
    label: "keys.15",
    bits: 0,
    tap: "menu",
    size: 10,
    side: "centre",
    x: 7,
    from: "top",
    y: 2,
  },
  {
    id: "map",
    label: "keys.8",
    bits: 0,
    tap: "map",
    size: 10,
    side: "centre",
    x: -5,
    from: "top",
    y: 2,
  },
  {
    id: "camera",
    label: "keys.9",
    bits: 0,
    tap: "camera",
    size: 10,
    side: "centre",
    x: -17,
    from: "top",
    y: 2,
  },
];

/** The stick's place and size, layout units from the left and bottom edges. */
export const TOUCH_STICK = { size: 38, x: 9, y: 13 } as const;

/**
 * Whether the on-screen controls are offered: `?touch=1` / `?touch=0` decide,
 * else a device whose main pointer is a finger.
 */
export function wantsTouch(search: string, coarsePointer: boolean): boolean {
  const v = new URLSearchParams(search).get("touch");
  if (v === "1") return true;
  if (v === "0") return false;
  return coarsePointer;
}
