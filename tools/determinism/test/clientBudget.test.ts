import { describe, expect, test } from "bun:test";
import { type BudgetMeasure, LIMITS, overBudget } from "../src/clientBudget";

const inside: BudgetMeasure = {
  jsGzip: LIMITS.jsGzip,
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
    expect(overBudget({ ...inside, files: LIMITS.files + 1 })[0]).toStartWith("file count");
    expect(overBudget({ ...inside, largestFile: LIMITS.largestFile + 1 })[0]).toContain(
      "models/a/a.glb",
    );
  });

  test("the largest-file limit stays under Cloudflare's 25 MiB", () => {
    expect(LIMITS.largestFile).toBeLessThan(25 * 1024 * 1024);
  });
});
