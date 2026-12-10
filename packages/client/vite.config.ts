import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import preact from "@preact/preset-vite";
import { defineConfig, type Plugin } from "vite";
import { packArenaMeshes } from "./scripts/packModels";
import { cspMetaTag, headersFile } from "./src/build/securityHeaders";

/**
 * Short commit of the build, baked in for verification pins: a pin taken from a
 * stale tab is a real way to chase a bug that was already fixed. Empty string
 * when git is unavailable (tarball checkout, no history) — never fatal.
 */
function commitSha(): string {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

/**
 * Production builds only: the Content-Security-Policy as a <meta> right after
 * the charset, and Cloudflare's `_headers` file in the dist root
 * (src/build/securityHeaders.ts says why each is where it is). The dev server
 * is left alone — HMR needs the inline scripts the policy forbids.
 */
function securityHeaders(): Plugin {
  return {
    name: "metropolis-security-headers",
    apply: "build",
    transformIndexHtml(html) {
      const charset = '<meta charset="utf-8" />';
      if (!html.includes(charset)) {
        throw new Error("index.html: charset meta not found; cannot place the CSP");
      }
      return html.replace(charset, `${charset}\n    ${cspMetaTag()}`);
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "_headers", source: headersFile() });
    },
  };
}

/**
 * Production builds only: the arena meshes in dist are gzip-packed once the
 * bundle and public/ are written (scripts/packModels.ts says why).
 */
function packModels(): Plugin {
  let outDir = "dist";
  return {
    name: "metropolis-pack-models",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const packed = packArenaMeshes(outDir);
      const mb = (n: number): string => (n / (1024 * 1024)).toFixed(1);
      const before = packed.reduce((sum, p) => sum + p.bytes, 0);
      const after = packed.reduce((sum, p) => sum + p.packedBytes, 0);
      console.log(`packed ${packed.length} arena meshes: ${mb(before)} MB -> ${mb(after)} MB`);
    },
  };
}

export default defineConfig({
  // Preact transforms the menu's .tsx only (docs/specs/ui.md §1). It never
  // reaches the renderer: nothing drawn while a match runs uses JSX.
  plugins: [preact(), securityHeaders(), packModels()],
  define: {
    __COMMIT__: JSON.stringify(commitSha()),
  },
  resolve: {
    alias: {
      // Point straight at the sim source so vite transpiles the workspace TS
      // without a build step for the package.
      "@metropolis/sim": fileURLToPath(new URL("../sim/src/index.ts", import.meta.url)),
    },
  },
});
