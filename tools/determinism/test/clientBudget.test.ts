import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { type BudgetMeasure, LIMITS, measureDist, overBudget } from "../src/clientBudget";

const inside: BudgetMeasure = {
  jsGzip: LIMITS.jsGzip,
  firstLoadGzip: LIMITS.firstLoadGzip,
  cssGzip: LIMITS.cssGzip,
  html: LIMITS.html,
  total: LIMITS.total,
  largestFile: LIMITS.largestFile,
  largestName: "models/a/a.glb",
  files: LIMITS.files,
};

describe("client size budget", () => {
  test("a build exactly at the limits passes", () => {
    expect(overBudget(inside)).toEqual([]);
  });

  test("each crossed limit is reported by name", () => {
    expect(overBudget({ ...inside, jsGzip: LIMITS.jsGzip + 1 })).toHaveLength(1);
    expect(overBudget({ ...inside, jsGzip: LIMITS.jsGzip + 1 })[0]).toStartWith("JS gzip");
    expect(overBudget({ ...inside, firstLoadGzip: LIMITS.firstLoadGzip + 1 })).toEqual([
      "first load gzip: 600.0 KB (limit 600.0 KB)",
    ]);
    expect(overBudget({ ...inside, files: LIMITS.files + 1 })[0]).toStartWith("file count");
    expect(overBudget({ ...inside, largestFile: LIMITS.largestFile + 1 })[0]).toContain(
      "models/a/a.glb",
    );
  });

  test("the largest-file limit stays under Cloudflare's 25 MiB", () => {
    expect(LIMITS.largestFile).toBeLessThan(25 * 1024 * 1024);
  });

  // docs/specs/lazy-maps.md AC-17, AC-18.
  test("the first load is under 600 KB gzip and all code and maps stay under 1200 KB", () => {
    expect(LIMITS.firstLoadGzip).toBe(600 * 1024);
    expect(LIMITS.jsGzip).toBe(1200 * 1024);
  });

  test("the first load is the code and the boot arena; the total counts every arena", () => {
    const dist = mkdtempSync(join(tmpdir(), "budget-"));
    try {
      mkdirSync(join(dist, "assets"));
      const files: Record<string, string> = {
        "index.html": "<!doctype html>",
        "assets/index-abc.js": "console.log('code');".repeat(50),
        "assets/urban-jungle-abc.json": JSON.stringify({
          id: "urban-jungle",
          pad: "u".repeat(900),
        }),
        "assets/venice-beach-abc.json": JSON.stringify({
          id: "venice-beach",
          pad: "v".repeat(700),
        }),
        "assets/index-abc.css": "body{}",
      };
      for (const [name, text] of Object.entries(files)) writeFileSync(join(dist, name), text);
      const gz = (name: string): number => gzipSync(files[name]).length;
      const m = measureDist(dist);
      expect(m.firstLoadGzip).toBe(gz("assets/index-abc.js") + gz("assets/urban-jungle-abc.json"));
      expect(m.jsGzip).toBe(m.firstLoadGzip + gz("assets/venice-beach-abc.json"));
      expect(m.files).toBe(5);
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });
});
