// The results page's layout maths, pure and DOM-free (fcop-fidelity.md V7):
// what the original's page shows where on its 640 x 480 screen and in which
// colours (RE mission/results.c 0x004080a0 and its column formatter
// 0x004084b0). Since the owner's decision of 2026-12-09 the page is HTML
// (resultsPage.ts), so a line is its text, the x it is centred on and its top,
// not a pen position in the bitmap font; and the footer's "press the MAP key"
// line is the page's buttons. This file allocates only when a page opens.

import { STAT_FIRST_TIME_KEY, STAT_KEYS } from "@metropolis/sim";
import { SIDE_BLUE } from "../sides";
import {
  HEAD_COLOUR,
  HEAD_LEFT_X,
  HEAD_RIGHT_X,
  HEAD_SPAN,
  HEAD_Y,
  LEVEL_SPAN,
  LEVEL_X,
  LEVEL_Y,
  RESULTS_COLUMNS,
  RESULTS_RECTS,
  RESULTS_TEXTS,
  TEXT_LOSER,
  TEXT_WINNER,
} from "./fcopResults.generated";

/** The colour of the level line, whose colour blinks (the page fills it in). */
export const COLOUR_BLINK = -1;

/** C's signed division: truncates toward zero. */
function idiv(a: number, b: number): number {
  return Math.trunc(a / b);
}

/** The x a column's lines are centred on, 640 units (0x004085b6: x - width / 4 of 320). */
export function columnCentre(x: number): number {
  return x * 2;
}

/** The centre of a head, the level or the footer: `(span - width) / 4 + x` of 320. */
export function spanCentre(span: number, x: number): number {
  return span / 2 + x * 2;
}

/** printf's `%02ld`: at least two characters, zero-padded, the sign counted. */
function pad2(n: number): string {
  const s = `${n}`;
  return s.length >= 2 ? s : `0${s}`;
}

/**
 * A figure as the page prints it (0x0040852e): `%ld` below key 0xf; from it on
 * a time on the 300 Hz frame clock as `%02ld:%02ld` of (v + 150) / 300 seconds
 * split by sixty, every divide signed and truncating (0x00408536..0x00408578).
 */
export function formatFigure(key: number, value: number): string {
  const v = value | 0;
  if (key < STAT_FIRST_TIME_KEY) return `${v}`;
  const seconds = idiv((v + 150) | 0, 300);
  return `${pad2(idiv(seconds, 60))}:${pad2(seconds % 60)}`;
}

/** "LEVEL %02d" of the level just played. */
export function levelText(level: number): string {
  return `LEVEL ${pad2(level | 0)}`;
}

/** The two heads: WINNER over the side that won, LOSER over the other (0x004081d1). */
export function headTexts(winner: number): readonly [string, string] {
  const lost = winner !== 0; // `lost` is slot 0's
  return [
    RESULTS_TEXTS[lost ? TEXT_LOSER : TEXT_WINNER],
    RESULTS_TEXTS[lost ? TEXT_WINNER : TEXT_LOSER],
  ];
}

/** A way out of the page: the Map Key's (another round) or the Camera Key's (quit). */
export type PageAction = "again" | "quit";
/** A button: what it does and which caption it carries. */
export interface PageButton {
  readonly action: PageAction;
  readonly caption: "again" | "next" | "quit";
}

const BUTTON_AGAIN: PageButton = { action: "again", caption: "again" };
const BUTTON_NEXT: PageButton = { action: "again", caption: "next" };
const BUTTON_QUIT: PageButton = { action: "quit", caption: "quit" };

/**
 * The ways out, as the original's footer offers them (0x00408398): quit only
 * in a network session; the next level with one viewport after slot 0 won;
 * play again otherwise.
 */
export function pageButtons(online: boolean, solo: boolean, winner: number): readonly PageButton[] {
  if (online) return [BUTTON_QUIT];
  return [solo && winner === 0 ? BUTTON_NEXT : BUTTON_AGAIN, BUTTON_QUIT];
}

/** What the page shows, read once when it opens. */
export interface ResultsInput {
  /** writeResultsSnapshot's figures: STAT_KEYS per slot, slot 0 first. */
  readonly figures: Float32Array;
  /** The winning team (slot). */
  readonly winner: number;
  /** An online match: the only way out is to quit. */
  readonly online: boolean;
  /** The Sky Captain's level just played (1..10), 0 for none: one viewport. */
  readonly level: number;
  /** The original side each slot holds on this arena (render/sides.ts sideOfTeam). */
  readonly sides: readonly [number, number];
}

/** A rect to fill: x, y, w, h in 640 units and its RGB, at half alpha (dim 1). */
export interface PageRect {
  readonly rect: readonly number[];
  readonly rgb: readonly number[];
}

/** One line of text: centred on `cx`, its top at `y`, 640 units. */
export interface PageLine {
  readonly text: string;
  readonly cx: number;
  readonly y: number;
  /** The HUD's text colour (COLOUR_BLINK: the level's). */
  readonly colour: number;
  /** A figure, as opposed to one of the original's strings (which have a German). */
  readonly figure: boolean;
}

/** The page: its rects, its lines in the original's draw order, and its buttons. */
export interface PageLayout {
  readonly rects: readonly PageRect[];
  readonly lines: readonly PageLine[];
  readonly buttons: readonly PageButton[];
}

/**
 * The page for `input`: the page rect, each head in its slot's side colour (the
 * original's slot 0 is always side 1, red, and so is Metropolis' since
 * SIM_VERSION 79), the footer bar; then the heads, the level and the eleven
 * columns, and the buttons on the bar.
 */
export function layoutPage(input: ResultsInput): PageLayout {
  const [page, red, blue, bar] = RESULTS_RECTS;
  const headRgb = (side: number) => (side === SIDE_BLUE ? blue.rgb : red.rgb);
  const rects: PageRect[] = [
    { rect: page.rect, rgb: page.rgb },
    { rect: red.rect, rgb: headRgb(input.sides[0]) },
    { rect: blue.rect, rgb: headRgb(input.sides[1]) },
    { rect: bar.rect, rgb: bar.rgb },
  ];
  const lines: PageLine[] = [];
  const [left, right] = headTexts(input.winner);
  const head = (text: string, x: number): PageLine => ({
    text,
    cx: spanCentre(HEAD_SPAN, x),
    y: HEAD_Y * 2,
    colour: HEAD_COLOUR,
    figure: false,
  });
  lines.push(head(left, HEAD_LEFT_X), head(right, HEAD_RIGHT_X));
  if (input.level > 0) {
    lines.push({
      text: levelText(input.level),
      cx: spanCentre(LEVEL_SPAN, LEVEL_X),
      y: LEVEL_Y * 2,
      colour: COLOUR_BLINK,
      figure: true,
    });
  }
  for (const col of RESULTS_COLUMNS) {
    for (const line of col.lines) {
      const figure = line.key !== undefined;
      const text =
        line.key !== undefined
          ? formatFigure(line.key, input.figures[(col.side === 1 ? 1 : 0) * STAT_KEYS + line.key])
          : RESULTS_TEXTS[line.text ?? 0];
      lines.push({ text, cx: columnCentre(col.x), y: line.y * 2, colour: col.colour, figure });
    }
  }
  return { rects, lines, buttons: pageButtons(input.online, input.level > 0, input.winner) };
}
