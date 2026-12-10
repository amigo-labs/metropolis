// Size budget of the BUILT client (`bun run build` first):
//
//   bun run budget
//
// The limits are the sizes measured when the budget was set (2026-12: one JS
// bundle of 1077 KB gzip, 4.7 KB of CSS gzip, a 7.6 KB index.html, 190 MB of
// dist in 739 files, the largest 17.0 MB) plus about a tenth of headroom; the
// first-load limit came with the arenas' map data leaving the bundle (2026-12:
// 533 KB measured, docs/specs/lazy-maps.md); the CSS limit went from 8 to 9 KB
// with the loading screen's key legend (2026-12, owner's decision). A
// change that crosses one is not forbidden — it is a decision: raise the
// number in the same commit and say why.
//
// Two limits are not ours. Cloudflare's static assets refuse a file over
// 25 MiB and a deploy over 20 000 files (wrangler.toml [assets]), so the build
// would pass here and fail at the deploy.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { CLIENT_DIR } from "./browserLaunch";

const KB = 1024;
const MB = 1024 * KB;

export interface BudgetLimits {
  /**
   * All of dist/assets/*.js and the arenas' map data (dist/assets/<arena>-*.json),
   * gzip: what it counted while the maps were inside the one JS bundle.
   */
  readonly jsGzip: number;
  /**
   * What the bare URL downloads before the menu shows: all of dist/assets/*.js
   * and the boot arena's map data, gzip (docs/specs/lazy-maps.md AC-17). The
   * other arenas arrive when they are played.
   */
  readonly firstLoadGzip: number;
  /** All of dist/assets/*.css, gzip. */
  readonly cssGzip: number;
  /** index.html as written (it inlines the debug overlay's styles). */
  readonly html: number;
  /** Everything in dist: code plus the models, textures, audio and movies. */
  readonly total: number;
  /** The largest single file (Cloudflare static assets: 25 MiB). */
  readonly largestFile: number;
  /** Files in dist (Cloudflare static assets: 20 000). */
  readonly files: number;
}

export const LIMITS: BudgetLimits = {
  jsGzip: 1200 * KB,
  firstLoadGzip: 600 * KB,
  cssGzip: 9 * KB,
  html: 12 * KB,
  total: 210 * MB,
  largestFile: 24 * MB,
  files: 2000,
};

export interface BudgetMeasure {
  readonly jsGzip: number;
  readonly firstLoadGzip: number;
  readonly cssGzip: number;
  readonly html: number;
  readonly total: number;
  readonly largestFile: number;
  readonly largestName: string;
  readonly files: number;
}

/** The arena the bare URL builds its menu world on (the client's URBAN_JUNGLE_ID). */
const BOOT_ARENA = "urban-jungle";

const fmt = (bytes: number): string =>
  bytes >= 10 * MB ? `${(bytes / MB).toFixed(1)} MB` : `${(bytes / KB).toFixed(1)} KB`;

/** One line per crossed limit; empty when the build is inside the budget. */
export function overBudget(m: BudgetMeasure, limits: BudgetLimits = LIMITS): string[] {
  const out: string[] = [];
  const check = (name: string, value: number, limit: number, show = fmt): void => {
    if (value > limit) out.push(`${name}: ${show(value)} (limit ${show(limit)})`);
  };
  check("JS gzip", m.jsGzip, limits.jsGzip);
  check("first load gzip", m.firstLoadGzip, limits.firstLoadGzip);
  check("CSS gzip", m.cssGzip, limits.cssGzip);
  check("index.html", m.html, limits.html);
  check("dist total", m.total, limits.total);
  check(`largest file ${m.largestName}`, m.largestFile, limits.largestFile);
  check("file count", m.files, limits.files, String);
  return out;
}

export function measureDist(dist: string): BudgetMeasure {
  let total = 0;
  let files = 0;
  let largestFile = 0;
  let largestName = "";
  const walk = (dir: string, rel: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      const name = rel === "" ? entry.name : `${rel}/${entry.name}`;
      if (entry.isDirectory()) {
        walk(path, name);
        continue;
      }
      const size = statSync(path).size;
      total += size;
      files++;
      if (size > largestFile) {
        largestFile = size;
        largestName = name;
      }
    }
  };
  walk(dist, "");
  const gzipOf = (ext: string, prefix = ""): number => {
    let sum = 0;
    for (const f of readdirSync(join(dist, "assets"))) {
      if (f.endsWith(ext) && f.startsWith(prefix)) {
        sum += gzipSync(readFileSync(join(dist, "assets", f))).length;
      }
    }
    return sum;
  };
  const js = gzipOf(".js");
  return {
    jsGzip: js + gzipOf(".json"),
    firstLoadGzip: js + gzipOf(".json", `${BOOT_ARENA}-`),
    cssGzip: gzipOf(".css"),
    html: statSync(join(dist, "index.html")).size,
    total,
    largestFile,
    largestName,
    files,
  };
}

if (import.meta.main) {
  const dist = join(CLIENT_DIR, "dist");
  if (!existsSync(join(dist, "index.html"))) {
    console.error("budget: packages/client/dist is missing — run `bun run build` first");
    process.exit(1);
  }
  const m = measureDist(dist);
  console.log(`JS:         ${fmt(m.jsGzip)} gzip (limit ${fmt(LIMITS.jsGzip)})`);
  console.log(`first load: ${fmt(m.firstLoadGzip)} gzip (limit ${fmt(LIMITS.firstLoadGzip)})`);
  console.log(`CSS:        ${fmt(m.cssGzip)} gzip (limit ${fmt(LIMITS.cssGzip)})`);
  console.log(`index.html: ${fmt(m.html)} (limit ${fmt(LIMITS.html)})`);
  console.log(
    `dist:       ${fmt(m.total)} in ${m.files} files (limits ${fmt(LIMITS.total)}, ${LIMITS.files})`,
  );
  console.log(
    `largest:    ${m.largestName}, ${fmt(m.largestFile)} (limit ${fmt(LIMITS.largestFile)})`,
  );
  const failures = overBudget(m);
  if (failures.length > 0) {
    console.error(failures.join("\n"));
    process.exit(1);
  }
  console.log("size budget kept");
}
