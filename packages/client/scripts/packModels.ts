// The arena meshes, gzip-packed at build time.
//
// An arena's .glb is 7-18 MB of plain vertex data that gzip brings down to a
// ninth (hollywood-keys: 17.8 MB -> 2.0 MB). A host compresses responses by
// content type, and Cloudflare's list has no `model/gltf-binary`, so the file
// would go out at its full size. The build therefore writes
// `models/<arena>/<arena>.glb.gz` in place of the .glb, and the client
// inflates it itself (src/render/packedGlb.ts) with the browser's own
// DecompressionStream: no decoder to ship, nothing the Content-Security-Policy
// has to allow.
//
// Mesh-level compression was measured and left: quantised or meshopt-encoded,
// the same file is 6-8 MB after gzip (their output no longer has the runs gzip
// feeds on), and meshopt's decoder is WebAssembly, which the policy forbids.
//
// Only the arena meshes: every other model is small, and its loader reads the
// .glb as it is. The dev server serves public/ unpacked.

import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

export interface PackedModel {
  /** Path under dist, e.g. `models/urban-jungle/urban-jungle.glb.gz`. */
  readonly file: string;
  readonly bytes: number;
  readonly packedBytes: number;
}

/**
 * Packs every `models/<name>/<name>.glb` under `dist` (the arena meshes are
 * the models named after their folder) to `<name>.glb.gz` and removes the
 * .glb. Returns what it packed; a dist without models packs nothing.
 */
export function packArenaMeshes(dist: string): PackedModel[] {
  const models = join(dist, "models");
  if (!existsSync(models)) return [];
  const out: PackedModel[] = [];
  for (const name of readdirSync(models).sort()) {
    const glb = join(models, name, `${name}.glb`);
    if (!existsSync(glb) || !statSync(glb).isFile()) continue;
    const bytes = readFileSync(glb);
    const packed = gzipSync(bytes, { level: 9 });
    writeFileSync(`${glb}.gz`, packed);
    rmSync(glb);
    out.push({
      file: `models/${name}/${name}.glb.gz`,
      bytes: bytes.length,
      packedBytes: packed.length,
    });
  }
  return out;
}
