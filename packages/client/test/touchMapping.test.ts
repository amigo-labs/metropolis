// The on-screen controls' pure half: a thumb's offset on the stick as the
// original's digital buttons, the button list, and when touch is offered.

import { describe, expect, test } from "bun:test";
import {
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
  BTN_ACTION,
  TRANSFORM_CHORD,
} from "@metropolis/sim";
import { stickButtons, TOUCH_BUTTONS, wantsTouch } from "../src/input/touchMapping";

describe("the stick is the original's four digital buttons", () => {
  const R = 100;
  test("at rest and inside the dead zone it presses nothing", () => {
    expect(stickButtons(0, 0, R)).toBe(0);
    expect(stickButtons(20, -20, R)).toBe(0);
  });

  test("the four directions (screen y grows downward)", () => {
    expect(stickButtons(0, -80, R)).toBe(BTN_FORWARD);
    expect(stickButtons(0, 80, R)).toBe(BTN_BACK);
    expect(stickButtons(80, 0, R)).toBe(BTN_TURN_RIGHT);
    expect(stickButtons(-80, 0, R)).toBe(BTN_TURN_LEFT);
  });

  test("a diagonal presses both, a slightly crooked push only one", () => {
    expect(stickButtons(60, -60, R)).toBe(BTN_FORWARD | BTN_TURN_RIGHT);
    expect(stickButtons(-60, 60, R)).toBe(BTN_BACK | BTN_TURN_LEFT);
    expect(stickButtons(15, -90, R)).toBe(BTN_FORWARD);
    expect(stickButtons(90, 15, R)).toBe(BTN_TURN_RIGHT);
  });

  test("a thumb dragged past the rim still counts", () => {
    expect(stickButtons(0, -400, R)).toBe(BTN_FORWARD);
  });
});

describe("the buttons", () => {
  test("every action of a match that the stick does not cover has one", () => {
    const bits = TOUCH_BUTTONS.map((b) => b.bits);
    for (const bit of [
      BTN_GUN,
      BTN_HEAVY,
      BTN_SPECIAL,
      BTN_JUMP,
      BTN_ACTION,
      BTN_CHANGE_TARGET,
      BTN_JINK_LEFT,
      BTN_JINK_RIGHT,
      TRANSFORM_CHORD,
    ]) {
      expect(bits).toContain(bit);
    }
    const taps = TOUCH_BUTTONS.filter((b) => b.tap).map((b) => b.tap);
    expect(taps.sort()).toEqual(["camera", "map", "menu"]);
  });

  test("ids are unique and each has a label key", () => {
    expect(new Set(TOUCH_BUTTONS.map((b) => b.id)).size).toBe(TOUCH_BUTTONS.length);
    for (const b of TOUCH_BUTTONS) expect(b.label).toMatch(/^keys\.\d+$/);
  });
});

describe("when the on-screen controls are offered", () => {
  test("on a coarse pointer, unless the URL says otherwise", () => {
    expect(wantsTouch("", true)).toBe(true);
    expect(wantsTouch("", false)).toBe(false);
    expect(wantsTouch("?touch=1", false)).toBe(true);
    expect(wantsTouch("?touch=0", true)).toBe(false);
  });
});
