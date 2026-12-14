// One sampler for everything the original draws, one for the HD option, and
// the atlases each of them reads (fcop-fidelity.md G3).

import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { HD_ANISOTROPY, sampleAsHd, sampleAsOriginal } from "../src/render/sampling";
import { TEX_VARIANTS } from "../src/render/texVariants";

const MODELS = join(import.meta.dir, "..", "public", "models");

/** Width and height out of a PNG's IHDR. */
function pngSize(bytes: Buffer): [number, number] {
  expect(bytes.subarray(1, 4).toString("latin1")).toBe("PNG");
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

/** Width and height out of a lossless WebP's VP8L header. */
function webpLosslessSize(bytes: Buffer): [number, number] {
  expect(bytes.subarray(0, 4).toString("latin1")).toBe("RIFF");
  expect(bytes.subarray(8, 16).toString("latin1")).toBe("WEBPVP8L");
  expect(bytes[20]).toBe(0x2f);
  const bits = bytes.readUInt32LE(21);
  return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
}

const arenas = readdirSync(MODELS).filter((id) => existsSync(join(MODELS, id, `${id}.glb`)));

describe("texture sampling", () => {
  test("the original's sampler is bilinear without mipmaps or anisotropy", () => {
    const texture = new THREE.Texture();
    texture.anisotropy = 16;
    const version = texture.version;
    sampleAsOriginal(texture);
    expect(texture.magFilter).toBe(THREE.LinearFilter);
    expect(texture.minFilter).toBe(THREE.LinearFilter);
    expect(texture.generateMipmaps).toBe(false);
    expect(texture.anisotropy).toBe(1);
    expect(texture.version).toBeGreaterThan(version);
  });

  test("the HD sampler is trilinear with anisotropy", () => {
    const texture = new THREE.Texture();
    sampleAsOriginal(texture);
    sampleAsHd(texture);
    expect(texture.magFilter).toBe(THREE.LinearFilter);
    expect(texture.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    expect(texture.generateMipmaps).toBe(true);
    expect(texture.anisotropy).toBe(HD_ANISOTROPY);
  });
});

describe("arena atlases", () => {
  test("every arena ships both variants", () => {
    expect(arenas.length).toBe(6);
    for (const id of arenas) {
      expect(existsSync(join(MODELS, id, TEX_VARIANTS.original))).toBe(true);
      expect(existsSync(join(MODELS, id, TEX_VARIANTS.hd))).toBe(true);
    }
  });

  test("Classic is at the original's resolution: a quarter of the x4 HD atlas", () => {
    for (const id of arenas) {
      const classic = pngSize(readFileSync(join(MODELS, id, TEX_VARIANTS.original)));
      const hd = webpLosslessSize(readFileSync(join(MODELS, id, TEX_VARIANTS.hd)));
      expect([id, classic[0] * 4, classic[1] * 4]).toEqual([id, hd[0], hd[1]]);
    }
  });

  test("each arena .glb names the atlas the loaders read a variant for", () => {
    for (const id of arenas) {
      const glb = readFileSync(join(MODELS, id, `${id}.glb`));
      const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString("utf8")) as {
        images: { uri?: string }[];
      };
      expect(json.images.map((image) => image.uri)).toEqual(["atlas.png"]);
    }
  });
});
