// The HUD's DOM pieces (docs/specs/ui.md §2): text, plates, gauges and the
// badge as HTML elements in the original's 640 x 480 units, so the browser
// rasterises them at the display's own pixels whatever the window's size.
//
// A group is one corner's block of the 640 space: its children are placed in
// 640 units and the group is scaled by hudLayout's `s` about the corner it is
// anchored to (the same rule placeRect states: the left half hangs on the left
// edge, the right half on the right, likewise top and bottom).
//
// Raw DOM, write-on-change, no allocation in the frame loop (AGENTS.md
// renderer rule 1): every string an element is given is built here, once, and
// a number is written digit by digit into text nodes that exist from the start.

import { HUD, TEXT_COLOURS } from "../fcopPresentation.generated";
import { HUD_H, HUD_W, hudScale } from "./hudLayout";
import { GAUGE_PX, gaugeRgb } from "./hudRules";

const rgb = (c: readonly number[], a = 1): string =>
  a === 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`;

/** The text colours of `session.c` as CSS colours, by index. */
export const TEXT_CSS: readonly string[] = TEXT_COLOURS.map((c) => rgb(c));

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

/** One corner's block of the 640 space. */
export interface HudGroup {
  readonly el: HTMLDivElement;
  /** The block's corner in 640 units: children are placed relative to it. */
  readonly x: number;
  readonly y: number;
  /** Re-scales the group for a viewport (CSS px). */
  place(vw: number, vh: number): void;
}

/** Builds the group for the 640-space rect and appends it to `parent`. */
export function hudGroup(
  parent: HTMLElement,
  x: number,
  y: number,
  w: number,
  h: number,
): HudGroup {
  const el = document.createElement("div");
  const right = x >= HUD_W / 2;
  const bottom = y >= HUD_H / 2;
  el.className = "mhud-g";
  const st = el.style;
  st.width = `${w}px`;
  st.height = `${h}px`;
  // The rect's far edge keeps its distance from the screen's edge, scaled.
  const dx = right ? HUD_W - (x + w) : x;
  const dy = bottom ? HUD_H - (y + h) : y;
  st.transformOrigin = `${right ? "100%" : "0"} ${bottom ? "100%" : "0"}`;
  parent.appendChild(el);
  return {
    el,
    x,
    y,
    place(vw, vh) {
      const s = hudScale(vw, vh);
      if (right) st.right = `${dx * s}px`;
      else st.left = `${dx * s}px`;
      if (bottom) st.bottom = `${dy * s}px`;
      else st.top = `${dy * s}px`;
      st.transform = `scale(${s})`;
    },
  };
}

/** A child of `group` at the 640-space rect (w, h of 0 leave the size to CSS). */
export function hudBox(
  group: HudGroup,
  className: string,
  x: number,
  y: number,
  w = 0,
  h = 0,
): HTMLDivElement {
  const el = document.createElement("div");
  el.className = className;
  const st = el.style;
  st.left = `${x - group.x}px`;
  st.top = `${y - group.y}px`;
  if (w > 0) st.width = `${w}px`;
  if (h > 0) st.height = `${h}px`;
  group.el.appendChild(el);
  return el;
}

/** A number written digit by digit; never builds a string. */
export interface HudNumber {
  /** Shows `value` zero-padded to `pad` digits (the original's "%0Nld"; 0 = "%ld"). */
  set(value: number, pad: number): void;
}

/** Appends `max` digit text nodes to `parent`. */
export function hudNumber(parent: Node, max: number): HudNumber {
  const nodes: Text[] = [];
  const last = new Int8Array(max).fill(-2);
  for (let i = 0; i < max; i++) {
    const n = document.createTextNode("");
    nodes.push(n);
    parent.appendChild(n);
  }
  return {
    set(value, pad) {
      let v = value < 0 ? 0 : Math.floor(value);
      const least = pad < 1 ? 1 : pad;
      for (let i = max - 1; i >= 0; i--) {
        const d = v > 0 || max - 1 - i < least ? v % 10 : -1;
        if (last[i] !== d) {
          last[i] = d;
          nodes[i].data = d < 0 ? "" : DIGITS[d];
        }
        v = Math.floor(v / 10);
      }
    },
  };
}

/** A text colour setter for `el` that writes only on a change. */
export function hudColour(el: HTMLElement): (colour: number) => void {
  let last = -1;
  return (colour) => {
    if (colour === last) return;
    last = colour;
    el.style.color = TEXT_CSS[colour] ?? TEXT_CSS[8];
  };
}

// --- the armour gauge ----------------------------------------------------------

/** The fill's colour per gauge value, plain then dimmed (a third's blink halves it). */
const GAUGE_CSS: string[] = [];
{
  const c = [0, 0, 0];
  for (let v = 0; v <= GAUGE_PX; v++) {
    gaugeRgb(v / GAUGE_PX, c);
    GAUGE_CSS.push(rgb(c), rgb([c[0] >> 1, c[1] >> 1, c[2] >> 1]));
  }
}
/** The invulnerable arm's flat blue, plain then dimmed. */
const BLUE_RGB = HUD.gauge.invulnerableRgb;
const BLUE = [rgb(BLUE_RGB), rgb([BLUE_RGB[0] >> 1, BLUE_RGB[1] >> 1, BLUE_RGB[2] >> 1])];

const HEIGHTS: string[] = [];
for (let v = 0; v <= GAUGE_PX; v++) HEIGHTS.push(`${v}px`);

type Rect = readonly [number, number, number, number];

export interface HudGauge {
  /**
   * `value` 0..96 px of fill, `dim` the blink's dark half, `blue` the
   * invulnerable arm's colour; `shown` false hides the whole gauge.
   */
  set(value: number, dim: boolean, blue: boolean, shown: boolean): void;
  /** Stands the gauge at `altX` (the invulnerable arm's place) or back at its own. */
  shift(alt: boolean): void;
}

/**
 * One gauge (draw.c:803-866): the half-alpha backing, the fill growing from the
 * bottom — two Gouraud quads, a quarter of the colour at the edges and all of it
 * at the seam, here the colour under a black edge-to-centre gradient — and the
 * five ticks.
 */
export function hudGauge(
  group: HudGroup,
  backing: Rect,
  ticks: readonly Rect[],
  altX = backing[0],
): HudGauge {
  const el = hudBox(group, "mhud-gauge", backing[0], backing[1], backing[2], backing[3]);
  el.style.background = rgb(HUD.gauge.backingRgb, 0.5);
  const fill = document.createElement("div");
  fill.className = "mhud-gauge-fill";
  el.appendChild(fill);
  const tick = rgb(HUD.gauge.tickRgb);
  for (const t of ticks) {
    const d = document.createElement("div");
    d.className = "mhud-gauge-tick";
    d.style.cssText = `left:${t[0] - backing[0]}px;top:${t[1] - backing[1]}px;width:${t[2]}px;height:${t[3]}px;background:${tick}`;
    el.appendChild(d);
  }
  let lastValue = -1;
  let lastColour = -1;
  let lastShown = true;
  const lefts = [`${backing[0] - group.x}px`, `${altX - group.x}px`];
  let lastAlt = false;
  return {
    set(value, dim, blue, shown) {
      if (shown !== lastShown) {
        lastShown = shown;
        el.style.visibility = shown ? "visible" : "hidden";
      }
      if (!shown) return;
      if (value !== lastValue) {
        lastValue = value;
        fill.style.height = HEIGHTS[value];
      }
      const colour = blue ? 1000 + (dim ? 1 : 0) : value * 2 + (dim ? 1 : 0);
      if (colour !== lastColour) {
        lastColour = colour;
        fill.style.backgroundColor = blue ? BLUE[dim ? 1 : 0] : GAUGE_CSS[colour];
      }
    },
    shift(alt) {
      if (alt === lastAlt) return;
      lastAlt = alt;
      el.style.left = lefts[alt ? 1 : 0];
    },
  };
}

// --- the badge -------------------------------------------------------------------

/** The Metropolis badge, 32 x 32 at (x, y): a shield reading METRO / POLIS. */
export function hudBadge(group: HudGroup, x: number, y: number): HTMLDivElement {
  const el = hudBox(group, "mhud-badge", x, y, 32, 32);
  const face = document.createElement("div");
  face.className = "mhud-badge-face";
  el.appendChild(face);
  for (const [cls, text] of [
    ["mhud-badge-top", "METRO"],
    ["mhud-badge-mid", "POLIS"],
    ["mhud-badge-low", "★"],
  ] as const) {
    const d = document.createElement("div");
    d.className = cls;
    d.textContent = text;
    el.appendChild(d);
  }
  return el;
}
