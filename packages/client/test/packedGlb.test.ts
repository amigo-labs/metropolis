// The arena meshes are gzip-packed by the build (scripts/packModels.ts) and
// inflated by the client (src/render/packedGlb.ts): what one writes, the other
// reads back byte for byte.

import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { packArenaMeshes } from "../scripts/packModels";
import { unpackGlb } from "../src/render/packedGlb";

const exact = (bytes: Uint8Array): ArrayBuffer =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;

describe("packed arena meshes", () => {
  test("the build packs the models named after their folder, and only those", async () => {
    const dist = mkdtempSync(join(tmpdir(), "pack-"));
    try {
      const arena = join(dist, "models", "urban-jungle");
      const units = join(dist, "models", "units");
      mkdirSync(arena, { recursive: true });
      mkdirSync(units, { recursive: true });
      const real = readFileSync(
        join(import.meta.dir, "..", "public", "models", "urban-jungle", "urban-jungle.glb"),
      );
      writeFileSync(join(arena, "urban-jungle.glb"), real);
      writeFileSync(join(arena, "atlas.png"), "png");
      writeFileSync(join(units, "tank.glb"), "glTF-unit");

      const packed = packArenaMeshes(dist);
      expect(packed.map((p) => p.file)).toEqual(["models/urban-jungle/urban-jungle.glb.gz"]);
      expect(packed[0].bytes).toBe(real.length);
      // The point of it: under a fifth of the mesh.
      expect(packed[0].packedBytes).toBeLessThan(real.length / 5);
      expect(existsSync(join(arena, "urban-jungle.glb"))).toBe(false);
      expect(existsSync(join(units, "tank.glb"))).toBe(true);
      expect(existsSync(join(arena, "atlas.png"))).toBe(true);

      const back = await unpackGlb(exact(readFileSync(join(arena, "urban-jungle.glb.gz"))));
      expect(Buffer.from(back).equals(real)).toBe(true);
      // A second build over the same dist finds nothing left to pack.
      expect(packArenaMeshes(dist)).toEqual([]);
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });

  test("a dist without models packs nothing", () => {
    const dist = mkdtempSync(join(tmpdir(), "pack-"));
    try {
      expect(packArenaMeshes(dist)).toEqual([]);
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });

  test("a .glb a server already inflated is taken as it is", async () => {
    const glb = new TextEncoder().encode("glTF and the rest");
    expect(new Uint8Array(await unpackGlb(exact(glb)))).toEqual(glb);
  });

  test("anything else is refused: an HTML fallback page, gzip of something else, nothing", async () => {
    const text = (s: string): ArrayBuffer => exact(new TextEncoder().encode(s));
    expect(unpackGlb(text("<!doctype html>"))).rejects.toThrow("neither gzip nor a .glb");
    expect(unpackGlb(exact(Bun.gzipSync(new TextEncoder().encode("not a mesh"))))).rejects.toThrow(
      "holds no .glb",
    );
    expect(unpackGlb(new ArrayBuffer(0))).rejects.toThrow();
  });
});
