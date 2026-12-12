// The Preferences switch for the enhanced weapon effects (ADR-007): on for a
// player who never chose, a stored choice kept, the URL over both, and the
// switch applied live.

import { afterEach, describe, expect, test } from "bun:test";
import { ARCHETYPE, createEventBuffer, EV_DEATH, pushEvent } from "@metropolis/sim";
import * as THREE from "three";
import { FxEnhance, parseFxEnhance } from "../src/render/fx/enhance";
import { loadFxPlusPref, saveFxPlusPref } from "../src/render/texVariants";

const realStorage = (globalThis as { localStorage?: unknown }).localStorage;

/** A localStorage of one record. */
function storage(initial: string | null) {
  let record = initial;
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: () => record,
    setItem: (_k: string, v: string) => {
      record = v;
    },
  };
  return () => record;
}

afterEach(() => {
  (globalThis as { localStorage?: unknown }).localStorage = realStorage;
});

function death(fx: FxEnhance): void {
  const ev = createEventBuffer();
  pushEvent(ev, EV_DEATH, 2, 0, ARCHETYPE.RUNNER);
  fx.pump(ev, (_t, _a, _b, _c, out) => {
    out[0] = 0;
    out[1] = 0;
    out[2] = 0;
    out[3] = 0;
    return true;
  });
}

describe("enhanced weapon effects preference", () => {
  test("on by default, a stored choice kept", () => {
    storage(null);
    expect(loadFxPlusPref()).toBe(true);
    storage("not json");
    expect(loadFxPlusPref()).toBe(true);
    storage(JSON.stringify({ fxplus: false }));
    expect(loadFxPlusPref()).toBe(false);
  });

  test("saving keeps the other graphics preferences", () => {
    const read = storage(JSON.stringify({ textures: "hd", bloom: false }));
    saveFxPlusPref(false);
    expect(JSON.parse(read() ?? "{}")).toEqual({ textures: "hd", bloom: false, fxplus: false });
    expect(loadFxPlusPref()).toBe(false);
  });

  test("?fxplus=off|on decides the boot state over the stored choice", () => {
    expect(parseFxEnhance(new URLSearchParams(""), false)).toBe(false);
    expect(parseFxEnhance(new URLSearchParams(""), true)).toBe(true);
    expect(parseFxEnhance(new URLSearchParams("fxplus=on"), false)).toBe(true);
    expect(parseFxEnhance(new URLSearchParams("fxplus=off"), true)).toBe(false);
  });

  test("the switch applies live: off drops what is in flight and draws nothing new", () => {
    const fx = new FxEnhance(new THREE.Scene(), true);
    death(fx);
    expect(fx.count).toBeGreaterThan(0);
    fx.enabled = false;
    expect(fx.count).toBe(0);
    death(fx);
    expect(fx.count).toBe(0);
    fx.enabled = true;
    death(fx);
    expect(fx.count).toBeGreaterThan(0);
  });
});
