// The Textures option on the models: HD swaps a registered texture's source and
// sampler, Classic gives the original's back (render/modelHd.ts).

import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import * as THREE from "three";
import { atlasTexels, createModelHd, modelPathOf } from "../src/render/modelHd";
import { HD_ANISOTROPY } from "../src/render/sampling";
import { atlasOffset } from "../src/render/teamUv";

function page(width = 512, height = 256): THREE.Texture {
  return new THREE.Texture({ width, height } as unknown as HTMLImageElement);
}

const hdSource = new THREE.TextureSource({ width: 2048, height: 1024 });

function harness(index: Record<string, string> = { "units/tank.glb": "abc" }) {
  const asked: string[] = [];
  let release: (() => void) | null = null;
  const hd = createModelHd({
    index: async () => index,
    source: async (key) => {
      asked.push(key);
      if (release === null) return hdSource;
      await new Promise<void>((done) => {
        release = done;
      });
      return hdSource;
    },
  });
  return {
    hd,
    asked,
    /** Holds the next atlas load until the returned function is called. */
    hold: () => {
      release = () => {};
      return () => release?.();
    },
  };
}

const settle = () => new Promise((done) => setTimeout(done, 0));

describe("model HD pages", () => {
  test("a model's path is its .glb's under /models/", () => {
    expect(modelPathOf("/models/units/tank.glb")).toBe("units/tank.glb");
    expect(modelPathOf("/models/props/la-cantina/prop-28.glb")).toBe(
      "props/la-cantina/prop-28.glb",
    );
  });

  test("a registered texture samples as the original does", () => {
    const { hd } = harness();
    const texture = page();
    hd.register(texture, "/models/units/tank.glb");
    expect(texture.magFilter).toBe(THREE.LinearFilter);
    expect(texture.minFilter).toBe(THREE.LinearFilter);
    expect(texture.generateMipmaps).toBe(false);
    expect(hd.size()).toBe(1);
  });

  test("HD swaps the source and the sampler, Classic gives them back", async () => {
    const { hd, asked } = harness();
    const texture = page();
    const own = texture.source;
    hd.register(texture, "/models/units/tank.glb");
    hd.set(true);
    await settle();
    expect(asked).toEqual(["abc"]);
    expect(texture.source).toBe(hdSource);
    expect(texture.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    expect(texture.anisotropy).toBe(HD_ANISOTROPY);
    hd.set(false);
    await settle();
    expect(texture.source).toBe(own);
    expect(texture.minFilter).toBe(THREE.LinearFilter);
    expect(texture.anisotropy).toBe(1);
  });

  test("a texture registered while HD is on gets the HD atlas", async () => {
    const { hd } = harness();
    hd.set(true);
    const texture = page();
    hd.register(texture, "/models/units/tank.glb");
    await settle();
    expect(texture.source).toBe(hdSource);
  });

  test("models that share pages share one atlas load", async () => {
    const { hd, asked } = harness({ "units/a.glb": "abc", "units/b.glb": "abc" });
    const a = page();
    const b = page();
    hd.register(a, "/models/units/a.glb");
    hd.register(b, "/models/units/b.glb");
    hd.set(true);
    await settle();
    expect(asked).toEqual(["abc"]);
    expect(a.source).toBe(b.source);
  });

  test("a model the index does not name keeps the original's", async () => {
    const { hd } = harness();
    const texture = page();
    const own = texture.source;
    hd.register(texture, "/models/units/unknown.glb");
    hd.set(true);
    await settle();
    expect(texture.source).toBe(own);
    expect(texture.minFilter).toBe(THREE.LinearFilter);
  });

  test("a build without HD pages keeps the original's", async () => {
    const warn = console.warn;
    console.warn = () => {};
    try {
      const hd = createModelHd({
        index: async () => {
          throw new Error("404");
        },
        source: async () => hdSource,
      });
      const texture = page();
      const own = texture.source;
      hd.register(texture, "/models/units/tank.glb");
      hd.set(true);
      await settle();
      expect(texture.source).toBe(own);
    } finally {
      console.warn = warn;
    }
  });

  test("an atlas that lands after Classic was chosen again is not applied", async () => {
    const { hd, hold } = harness();
    const texture = page();
    const own = texture.source;
    hd.register(texture, "/models/units/tank.glb");
    const release = hold();
    hd.set(true);
    await settle();
    hd.set(false);
    release();
    await settle();
    expect(texture.source).toBe(own);
    expect(texture.minFilter).toBe(THREE.LinearFilter);
  });

  test("a disposed texture leaves the option", async () => {
    const { hd } = harness();
    const texture = page();
    const own = texture.source;
    hd.register(texture, "/models/units/tank.glb");
    texture.dispose();
    expect(hd.size()).toBe(0);
    hd.set(true);
    await settle();
    expect(texture.source).toBe(own);
  });

  test("a texel offset is the same fraction of the atlas in both variants", async () => {
    const { hd } = harness();
    const texture = page(512, 256);
    hd.register(texture, "/models/units/tank.glb");
    const out = new Float32Array(4);
    atlasOffset(texture, 128, 64, out, 0);
    hd.set(true);
    await settle();
    expect(atlasTexels(texture)).toEqual({ width: 512, height: 256 });
    atlasOffset(texture, 128, 64, out, 2);
    expect([out[2], out[3]]).toEqual([out[0], out[1]]);
    expect([out[0], out[1]]).toEqual([0.25, 0.25]);
  });
});

// --- the committed pages (tools/textures/hdModels.py) ---------------------------

const MODELS = join(import.meta.dir, "..", "public", "models");
const FOLDERS = ["units", "fx", "props", "pa-props"];

function glbsUnder(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) glbsUnder(path, out);
    else if (entry.name.endsWith(".glb")) out.push(path);
  }
  return out;
}

/** The size of the first image a .glb embeds (a PNG), or null. */
function embeddedSize(path: string): [number, number] | null {
  const glb = readFileSync(path);
  const jsonLength = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString("utf8")) as {
    images?: { bufferView?: number }[];
    bufferViews: { byteOffset?: number }[];
  };
  const view = json.images?.find((image) => image.bufferView !== undefined)?.bufferView;
  if (view === undefined) return null;
  const at = 20 + jsonLength + 8 + (json.bufferViews[view].byteOffset ?? 0);
  return [glb.readUInt32BE(at + 16), glb.readUInt32BE(at + 20)];
}

/** The size of a lossy WebP: extended (VP8X, with alpha) or plain (VP8, opaque). */
function webpSize(path: string): [number, number] {
  const bytes = readFileSync(path);
  const format = bytes.subarray(8, 16).toString("latin1");
  if (format === "WEBPVP8X") return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
  expect(format).toBe("WEBPVP8 ");
  return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
}

describe("model HD assets", () => {
  const index = JSON.parse(readFileSync(join(MODELS, "hd", "index.json"), "utf8")) as Record<
    string,
    string
  >;
  const textured = FOLDERS.flatMap((folder) => glbsUnder(join(MODELS, folder)))
    .map((path) => ({ path, rel: relative(MODELS, path).split(sep).join("/") }))
    .filter(({ path }) => embeddedSize(path) !== null);

  test("the index names every textured model, and nothing else", () => {
    expect(Object.keys(index).sort()).toEqual(textured.map(({ rel }) => rel).sort());
  });

  test("every HD atlas is its model's pages at four times the size", () => {
    for (const { path, rel } of textured) {
      const own = embeddedSize(path) as [number, number];
      const hd = webpSize(join(MODELS, "hd", `${index[rel]}.webp`));
      expect([rel, hd[0], hd[1]]).toEqual([rel, own[0] * 4, own[1] * 4]);
    }
  });

  test("no HD atlas is left without a model", () => {
    const used = new Set(Object.values(index));
    const files = readdirSync(join(MODELS, "hd")).filter((name) => name.endsWith(".webp"));
    expect(files.map((name) => name.slice(0, -5)).sort()).toEqual([...used].sort());
  });
});
