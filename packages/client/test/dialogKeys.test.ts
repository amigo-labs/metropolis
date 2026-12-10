// A modal dialog's keyboard (menu/win9x/dialogKeys.ts): the pure parts, on
// stand-in elements. The mounted behaviour is in the browser smoke test.

import { describe, expect, test } from "bun:test";
import { dialogKeyDown, tabStops, tabTarget } from "../src/menu/win9x/dialogKeys";

interface Stub {
  disabled?: boolean;
  tabIndex: number;
  focused?: boolean;
  focus(): void;
}
const stub = (tabIndex = 0, disabled = false): Stub => ({
  tabIndex,
  disabled,
  focus() {
    this.focused = true;
  },
});
const rootOf = (els: Stub[], active: Stub | null = null) =>
  ({
    querySelectorAll: () => els,
    ownerDocument: { activeElement: active },
  }) as unknown as HTMLElement;
const key = (k: string, root: HTMLElement, shiftKey = false) => {
  const e = { key: k, shiftKey, currentTarget: root, prevented: false, stopped: false };
  return Object.assign(e, {
    preventDefault: () => void (e.prevented = true),
    stopPropagation: () => void (e.stopped = true),
  });
};

describe("a dialog's keyboard", () => {
  test("Tab stops skip disabled controls and those taken out of the order", () => {
    const [a, b, c, d] = [stub(), stub(0, true), stub(-1), stub()];
    expect(tabStops(rootOf([a, b, c, d]))).toEqual([a, d] as unknown as HTMLElement[]);
  });

  test("Tab wraps at both ends and takes back a focus that left the dialog", () => {
    const stops = [stub(), stub(), stub()] as unknown as HTMLElement[];
    expect(tabTarget(stops, stops[2], false)).toBe(stops[0]);
    expect(tabTarget(stops, stops[0], true)).toBe(stops[2]);
    expect(tabTarget(stops, stops[1], false)).toBeNull();
    expect(tabTarget(stops, stops[1], true)).toBeNull();
    expect(tabTarget(stops, null, false)).toBe(stops[0]);
    expect(tabTarget(stops, null, true)).toBe(stops[2]);
    expect(tabTarget([], null, false)).toBeNull();
  });

  test("Tab from the last control focuses the first and keeps the browser's step", () => {
    const [a, b] = [stub(), stub()];
    const e = key("Tab", rootOf([a, b], b));
    dialogKeyDown(e as unknown as KeyboardEvent, undefined);
    expect(a.focused).toBe(true);
    expect(e.prevented).toBe(true);
  });

  test("Tab inside the dialog is the browser's own", () => {
    const [a, b] = [stub(), stub()];
    const e = key("Tab", rootOf([a, b], a));
    dialogKeyDown(e as unknown as KeyboardEvent, undefined);
    expect(b.focused).toBeUndefined();
    expect(e.prevented).toBe(false);
  });

  test("Escape cancels a dialog that has a cancel, and goes no further", () => {
    let cancelled = 0;
    const e = key("Escape", rootOf([]));
    dialogKeyDown(e as unknown as KeyboardEvent, () => cancelled++);
    expect(cancelled).toBe(1);
    expect(e.stopped).toBe(true);
  });

  test("Escape passes a dialog without a cancel (the in-game menu ignores IDCANCEL)", () => {
    const e = key("Escape", rootOf([]));
    dialogKeyDown(e as unknown as KeyboardEvent, undefined);
    expect(e.prevented).toBe(false);
    expect(e.stopped).toBe(false);
  });
});
