// The results page (fcop-fidelity.md V7; RE mission/results.c 0x004080a0): the
// original's four half-alpha rects and its lines, each where the original puts
// it on its 640 x 480 screen and in its colour. By the owner's decision of
// 2026-12-09 it is HTML, not the bitmap font on a canvas: the lines are DOM
// text in the cockpit face, sharp at any size and in the player's language,
// and the footer's "press the MAP key ..." line is two buttons on the green
// bar. The figures are those of the moment it opens, as the original's are.
//
// Raw DOM, frame-loop world: the page is built when it opens, and `frame()`
// allocates nothing and writes only when the level line's blink flips.
//
// The ways out: the buttons, and still the original's two keys read through
// the player's bindings -- the Map Key plays again (the next level after a
// solo win) and wins over a Camera Key in the same frame; the Camera Key
// quits. Online there is only quitting. Escape does nothing.

import { original, t } from "../../i18n/locale";
import type { MessageKey } from "../../i18n/messages";
import { type Binding, codesOfKey, DEVICE_JOYSTICK, DEVICE_KEYBOARD } from "../../input/bindings";
import { firstPad, joyControlDown } from "../../input/gamepad";
import { TEXT_CSS } from "../hud/hudDom";
import { hudScale } from "../hud/hudLayout";
import { LEVEL_BLINK_BIT, LEVEL_COLOUR_OFF, LEVEL_COLOUR_ON } from "./fcopResults.generated";
import { COLOUR_BLINK, layoutPage, type PageButton, type ResultsInput } from "./resultsLayout";
import "./results.css";

/** The binding slots of the two keys (bindings.ts SLOT_NAMES). */
const SLOT_MAP = 8;
const SLOT_CAMERA = 9;
/** The original's frame clock: 300 units a second (the blink reads its bit 5). */
const FRAME_CLOCK_PER_MS = 0.3;

const CAPTIONS: Readonly<Record<PageButton["caption"], MessageKey>> = {
  again: "results.again",
  next: "results.next",
  quit: "results.quit",
};

export interface ResultsPageOptions {
  /** Player 1's bindings, read when the page opens. */
  readonly bindings: () => readonly Binding[];
  /** Another round (the next level after a solo win): the button or the Map Key. */
  readonly onAgain: () => void;
  /** Back to the menu: the button or the Camera Key. */
  readonly onQuit: () => void;
}

export interface ResultsPage {
  readonly isOpen: () => boolean;
  /** Opens the page on the figures of this moment. */
  open(input: ResultsInput): void;
  close(): void;
  /** Once a frame: the level's blink, the pad's keys, and the way out. */
  frame(nowMs: number): void;
}

export function createResultsPage(opts: ResultsPageOptions): ResultsPage {
  const root = document.createElement("div");
  root.id = "results-page";
  root.hidden = true;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "Results");
  // The root is the original's 640 x 480 screen, scaled to the viewport as the
  // HUD's box (results.css).
  const box = root;
  document.body.appendChild(root);

  let open = false;
  let online = false;
  /** The level line, whose colour blinks; null without a level. */
  let levelEl: HTMLElement | null = null;
  let blink = -1;
  let table: readonly Binding[] = [];
  let mapLatched = false;
  let cameraLatched = false;
  let padMapWas = false;
  let padCameraWas = false;

  // One listener for both buttons: no closure per button, none per page.
  box.addEventListener("click", (e) => {
    if (!open) return;
    const action = (e.target as HTMLElement).closest("button")?.dataset.action;
    if (action === "again") mapLatched = true;
    else if (action === "quit") cameraLatched = true;
  });

  /** Builds the page's elements; runs once per page, when it opens. */
  function build(input: ResultsInput): void {
    const page = layoutPage(input);
    box.textContent = "";
    levelEl = null;
    let bar: HTMLElement | null = null;
    for (const r of page.rects) {
      const el = document.createElement("div");
      el.style.left = `${r.rect[0]}px`;
      el.style.top = `${r.rect[1]}px`;
      el.style.width = `${r.rect[2]}px`;
      el.style.height = `${r.rect[3]}px`;
      // Every rect at dim 1: half alpha over the world behind.
      el.style.background = `rgb(${r.rgb[0]} ${r.rgb[1]} ${r.rgb[2]} / 50%)`;
      box.appendChild(el);
      bar = el; // the footer bar is the last rect
    }
    for (const line of page.lines) {
      const el = document.createElement("span");
      // Centred on its x, as the original centres a column's line.
      el.style.transform = "translateX(-50%)";
      el.textContent = line.figure ? line.text : original(line.text);
      el.style.left = `${line.cx}px`;
      el.style.top = `${line.y}px`;
      if (line.colour === COLOUR_BLINK) levelEl = el;
      else el.style.color = TEXT_CSS[line.colour];
      box.appendChild(el);
    }
    if (bar) {
      bar.style.textAlign = "center";
      for (const b of page.buttons) {
        const el = document.createElement("button");
        el.type = "button";
        el.className = "fe-btn";
        el.dataset.action = b.action;
        el.textContent = t(CAPTIONS[b.caption]);
        bar.appendChild(el);
      }
    }
  }

  function isKey(slot: number, code: string): boolean {
    const b = table[slot];
    return b !== undefined && b.device === DEVICE_KEYBOARD && codesOfKey(b.code).includes(code);
  }

  function onKey(e: KeyboardEvent): void {
    if (!open) return;
    const map = isKey(SLOT_MAP, e.code);
    const camera = isKey(SLOT_CAMERA, e.code);
    // Escape is no key of the page's; the bound two belong to it.
    if (map || camera || e.code === "Escape") e.preventDefault();
    if (e.repeat) return;
    if (map) mapLatched = true;
    if (camera) cameraLatched = true;
  }
  window.addEventListener("keydown", onKey, true);

  function padDown(slot: number): boolean {
    const b = table[slot];
    if (b === undefined || b.device !== DEVICE_JOYSTICK) return false;
    const pad = firstPad();
    return pad !== null && joyControlDown(pad, b.code);
  }

  return {
    isOpen: () => open,
    open(input: ResultsInput): void {
      build(input);
      online = input.online;
      table = opts.bindings();
      mapLatched = false;
      cameraLatched = false;
      // A key already held when the page opens is not a press of it.
      padMapWas = padDown(SLOT_MAP);
      padCameraWas = padDown(SLOT_CAMERA);
      // The HUD's box: the 4:3 fit of the original's screen.
      const scale = hudScale(window.innerWidth, window.innerHeight);
      box.style.transform = `scale(${scale})`;
      blink = -1;
      open = true;
      root.hidden = false;
    },
    close(): void {
      if (!open) return;
      open = false;
      levelEl = null;
      box.textContent = "";
      root.hidden = true;
    },
    frame(nowMs: number): void {
      if (!open) return;
      if (levelEl) {
        const bit = (Math.floor(nowMs * FRAME_CLOCK_PER_MS) >> LEVEL_BLINK_BIT) & 1;
        if (bit !== blink) {
          blink = bit;
          levelEl.style.color = TEXT_CSS[bit === 1 ? LEVEL_COLOUR_ON : LEVEL_COLOUR_OFF];
        }
      }
      const padMap = padDown(SLOT_MAP);
      const padCamera = padDown(SLOT_CAMERA);
      if (padMap && !padMapWas) mapLatched = true;
      if (padCamera && !padCameraWas) cameraLatched = true;
      padMapWas = padMap;
      padCameraWas = padCamera;
      // 0x004083fb..0x0040848e: online only quitting; else another round
      // first, then quitting.
      const again = !online && mapLatched;
      const quit = cameraLatched;
      mapLatched = false;
      cameraLatched = false;
      if (again) opts.onAgain();
      else if (quit) opts.onQuit();
    },
  };
}
