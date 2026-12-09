// The results page's layout maths (render/results/resultsLayout.ts;
// fcop-fidelity.md V7) against the original's rules: results.c's centring and
// line positions (as the centre and top the HTML page places a line at), the
// figures' formats, the heads in their sides' colours and the buttons.

import { describe, expect, test } from "bun:test";
import {
  RESULTS_SNAPSHOT_LEN,
  STAT_CURRENT_POINTS,
  STAT_FIRST_DEATH,
  STAT_KEYS,
  STAT_TANKS_CREATED,
  STAT_TOTAL_TIME,
} from "@metropolis/sim";
import {
  RESULTS_COLUMNS,
  RESULTS_RECTS,
  RESULTS_TEXTS,
} from "../src/render/results/fcopResults.generated";
import {
  COLOUR_BLINK,
  columnCentre,
  formatFigure,
  headTexts,
  layoutPage,
  levelText,
  pageButtons,
  spanCentre,
} from "../src/render/results/resultsLayout";
import { SIDE_BLUE, SIDE_RED } from "../src/render/sides";

describe("the generated page data", () => {
  test("carries the 25 strings, the four rects and the eleven columns", () => {
    expect(RESULTS_TEXTS.length).toBe(25);
    expect(RESULTS_TEXTS[0]).toBe("W I N N E R");
    expect(RESULTS_TEXTS[24]).toBe("press \x13the CAMERA key\x12 to quit");
    expect(RESULTS_RECTS.map((r) => r.rect)).toEqual([
      [20, 62, 600, 356],
      [20, 38, 300, 24],
      [320, 38, 300, 24],
      [20, 418, 600, 24],
    ]);
    expect(RESULTS_RECTS[1].rgb).toEqual([192, 0, 0]); // side 1's head, red
    expect(RESULTS_RECTS[2].rgb).toEqual([0, 0, 192]);
    expect(RESULTS_COLUMNS.length).toBe(11);
    // Twenty figures a side, keys 0..19 each once.
    for (const side of [0, 1]) {
      const keys = RESULTS_COLUMNS.filter((c) => c.side === side)
        .flatMap((c) => c.lines.map((l) => l.key ?? -1))
        .sort((a, b) => a - b);
      expect(keys).toEqual([...Array(STAT_KEYS).keys()]);
    }
  });

  test("lays the lines out by the formatter's rule: from y 0x21, 9 a byte, a half line 5", () => {
    const labels = RESULTS_COLUMNS[0].lines.map((l) => l.y);
    expect(labels).toEqual([42, 51, 60, 69, 92, 115, 129, 138, 147, 161, 170, 179, 188, 197]);
  });
});

describe("where a line sits", () => {
  test("a column's lines are centred on twice its x of 320", () => {
    expect(columnCentre(160)).toBe(320);
    expect(columnCentre(40)).toBe(80);
  });

  test("a head, the level and the bar are centred in their span", () => {
    // (span - width) / 4 + x of 320 is the left edge: the centre is span / 2 + 2x.
    expect(spanCentre(300, 10)).toBe(170);
    expect(spanCentre(300, 160)).toBe(470);
    expect(spanCentre(600, 10)).toBe(320);
  });
});

describe("figures", () => {
  test("prints counts as %ld and times as mm:ss of (v + 150) / 300", () => {
    expect(formatFigure(STAT_TANKS_CREATED, 12)).toBe("12");
    expect(formatFigure(STAT_CURRENT_POINTS, 0)).toBe("0");
    expect(formatFigure(STAT_FIRST_DEATH, 0)).toBe("00:00");
    expect(formatFigure(STAT_FIRST_DEATH, 149)).toBe("00:00");
    expect(formatFigure(STAT_FIRST_DEATH, 150)).toBe("00:01");
    expect(formatFigure(STAT_TOTAL_TIME, 300 * 75)).toBe("01:15");
    expect(formatFigure(STAT_TOTAL_TIME, 300 * 3600)).toBe("60:00");
    // The original's truncating divides on a negative time (results.c's note).
    expect(formatFigure(STAT_TOTAL_TIME, -45151)).toBe("-2:-30");
  });

  test("names the level just played", () => {
    expect(levelText(3)).toBe("LEVEL 03");
    expect(levelText(10)).toBe("LEVEL 10");
  });
});

describe("heads and footer", () => {
  test("puts WINNER over the side that won", () => {
    expect(headTexts(0)).toEqual(["W I N N E R", "L O S E R"]);
    expect(headTexts(1)).toEqual(["L O S E R", "W I N N E R"]);
  });

  test("offers only quit online, the next level after a solo win, else play again", () => {
    expect(pageButtons(true, false, 0).map((b) => b.caption)).toEqual(["quit"]);
    expect(pageButtons(false, true, 0).map((b) => b.caption)).toEqual(["next", "quit"]);
    expect(pageButtons(false, true, 1).map((b) => b.caption)).toEqual(["again", "quit"]);
    expect(pageButtons(false, false, 0).map((b) => b.caption)).toEqual(["again", "quit"]);
    // The next level is the Map Key's way out, as another round is.
    expect(pageButtons(false, true, 0).map((b) => b.action)).toEqual(["again", "quit"]);
  });
});

describe("the page", () => {
  const figures = new Float32Array(RESULTS_SNAPSHOT_LEN);
  figures[STAT_TANKS_CREATED] = 7;
  figures[STAT_KEYS + STAT_TANKS_CREATED] = 3;

  test("colours each head by the side its slot holds", () => {
    const red = layoutPage({ figures, winner: 0, online: false, level: 4, sides: [1, 2] });
    expect(red.rects[1].rgb).toEqual(RESULTS_RECTS[1].rgb);
    expect(red.rects[2].rgb).toEqual(RESULTS_RECTS[2].rgb);
    // The heads follow the sides given, not the slot: La Cantina's slot 0 held
    // side 2 until SIM_VERSION 79 (render/sides.ts).
    const blue = layoutPage({
      figures,
      winner: 0,
      online: false,
      level: 4,
      sides: [SIDE_BLUE, SIDE_RED],
    });
    expect(blue.rects[1].rect).toEqual(RESULTS_RECTS[1].rect);
    expect(blue.rects[1].rgb).toEqual(RESULTS_RECTS[2].rgb);
    expect(blue.rects[2].rgb).toEqual(RESULTS_RECTS[1].rgb);
  });

  test("shows each side's figures in its own columns, the level blinking", () => {
    const solo = layoutPage({ figures, winner: 0, online: false, level: 4, sides: [1, 2] });
    const online = layoutPage({ figures, winner: 0, online: true, level: 0, sides: [1, 2] });
    // The level line is the only blinking text, and only in one viewport.
    expect(solo.lines.filter((l) => l.colour === COLOUR_BLINK).map((l) => l.text)).toEqual([
      "LEVEL 04",
    ]);
    expect(online.lines.some((l) => l.colour === COLOUR_BLINK)).toBe(false);
    // Tanks Created: x 40 (left) and 280 (right) of 320, y 42.
    expect(solo.lines).toContainEqual({ text: "7", cx: 80, y: 84, colour: 8, figure: true });
    expect(solo.lines).toContainEqual({ text: "3", cx: 560, y: 84, colour: 8, figure: true });
    // The heads over their rects, the labels down the middle.
    expect(solo.lines[0]).toEqual({
      text: "W I N N E R",
      cx: 170,
      y: 40,
      colour: 8,
      figure: false,
    });
    expect(solo.lines).toContainEqual({ text: "Tanks", cx: 320, y: 84, colour: 9, figure: false });
    // The original's footer line is the page's buttons.
    expect(solo.lines.some((l) => l.text.includes("press"))).toBe(false);
    expect(solo.buttons.map((b) => b.caption)).toEqual(["next", "quit"]);
    expect(online.buttons.map((b) => b.caption)).toEqual(["quit"]);
  });
});
