// The HD variant of the models' texture pages: the Textures option
// (ADR-005, render/texVariants.ts) for everything that is not the terrain.
//
// Every FCOP model .glb embeds the original's pages as one atlas, and that is
// what a model draws. tools/textures/hdModels.py writes the same atlases
// upscaled x4 under /models/hd/, keyed by content (many models share pages),
// with an index from model path to key. When HD is chosen, each registered
// texture gets the HD atlas's source and the HD sampler in place of its own;
// Classic gives both back. The .glb, the UVs and the alpha codes are the same
// either way (docs/specs/assets.md §3).
//
// A texture's *source* is swapped, not its image: three keys a GPU texture by
// source and sampler, so textures that share pages share one upload, and the
// original's stays valid to return to. Nothing here runs in the frame loop:
// a load, a preference change or a texture's disposal.

import * as THREE from "three";
import { sampleAsHd, sampleAsOriginal } from "./sampling";

/** Model path under /models/ (`units/runner.glb`) -> HD atlas key. */
export type ModelHdIndex = Readonly<Record<string, string>>;

export interface ModelHdLoaders {
  /** The index; rejects when the build ships no HD pages. */
  readonly index: () => Promise<ModelHdIndex>;
  /** The HD atlas `key` as a texture source. */
  readonly source: (key: string) => Promise<THREE.TextureSource<unknown>>;
}

/** The size, in the original's texels, of the atlas a model texture holds. */
export interface AtlasTexels {
  readonly width: number;
  readonly height: number;
}

/**
 * A model texture's size in the original's texels, whichever variant it holds:
 * a texel offset (render/teamUv.ts) is a fraction of this, not of the image.
 */
export function atlasTexels(texture: THREE.Texture | null): AtlasTexels | null {
  const texels = (texture?.userData as { texels?: AtlasTexels } | undefined)?.texels;
  if (texels) return texels;
  const image = texture?.image as { width?: number; height?: number } | null | undefined;
  return image?.width && image.height ? { width: image.width, height: image.height } : null;
}

/** `/models/units/runner.glb` -> `units/runner.glb`. */
export function modelPathOf(url: string): string {
  const at = url.indexOf("/models/");
  return at < 0 ? url : url.slice(at + "/models/".length);
}

interface Entry {
  readonly path: string;
  readonly original: THREE.TextureSource<unknown>;
}

export interface ModelHd {
  /** Takes a model's texture under the option; `url` is its .glb's. */
  readonly register: (texture: THREE.Texture, url: string) => void;
  /** Chooses HD (true) or the original's pages for every registered texture. */
  readonly set: (hd: boolean) => void;
  readonly active: () => boolean;
  /** Registered textures, for the tests. */
  readonly size: () => number;
}

export function createModelHd(loaders: ModelHdLoaders): ModelHd {
  const entries = new Map<THREE.Texture, Entry>();
  let hd = false;
  let index: Promise<ModelHdIndex | null> | null = null;
  let sources = new Map<string, Promise<THREE.TextureSource<unknown> | null>>();

  const loadIndex = (): Promise<ModelHdIndex | null> => {
    index ??= loaders.index().catch((error: unknown) => {
      console.warn("[modelHd] no HD model pages, the models keep the original's", error);
      return null;
    });
    return index;
  };

  const loadSource = (key: string): Promise<THREE.TextureSource<unknown> | null> => {
    let pending = sources.get(key);
    if (!pending) {
      pending = loaders.source(key).catch((error: unknown) => {
        console.warn(`[modelHd] HD atlas ${key} did not load`, error);
        return null;
      });
      sources.set(key, pending);
    }
    return pending;
  };

  const original = (texture: THREE.Texture, entry: Entry): void => {
    texture.source = entry.original;
    sampleAsOriginal(texture);
  };

  const apply = async (texture: THREE.Texture, entry: Entry): Promise<void> => {
    if (!hd) {
      original(texture, entry);
      return;
    }
    const key = (await loadIndex())?.[entry.path];
    if (key === undefined) return;
    // The choice or the texture may be gone by the time the atlas is here.
    const wanted = sources;
    const source = await loadSource(key);
    if (!source || !hd || wanted !== sources || entries.get(texture) !== entry) return;
    texture.source = source;
    sampleAsHd(texture);
  };

  return {
    register(texture, url) {
      if (entries.has(texture)) return;
      const image = texture.image as { width?: number; height?: number } | null;
      if (image?.width && image.height) {
        const texels: AtlasTexels = { width: image.width, height: image.height };
        texture.userData.texels = texels;
      }
      const entry: Entry = { path: modelPathOf(url), original: texture.source };
      entries.set(texture, entry);
      const onDispose = (): void => {
        texture.removeEventListener("dispose", onDispose);
        entries.delete(texture);
      };
      texture.addEventListener("dispose", onDispose);
      sampleAsOriginal(texture);
      if (hd) void apply(texture, entry);
    },
    set(next) {
      if (next === hd) return;
      hd = next;
      // Classic drops the decoded HD atlases; their GPU copies go with the
      // last texture that leaves them.
      if (!hd) sources = new Map();
      for (const [texture, entry] of entries) void apply(texture, entry);
    },
    active: () => hd,
    size: () => entries.size,
  };
}

const HD_DIR = "/models/hd";

function browserLoaders(): ModelHdLoaders {
  return {
    index: async () => {
      const response = await fetch(`${HD_DIR}/index.json`);
      if (!response.ok) throw new Error(`index.json: ${response.status}`);
      return (await response.json()) as ModelHdIndex;
    },
    source: async (key) => {
      const url = `${HD_DIR}/${key}.webp`;
      // As GLTFLoader reads a model's own pages: unflipped, alpha as stored.
      if (typeof createImageBitmap === "function") {
        const loader = new THREE.ImageBitmapLoader();
        loader.setOptions({ premultiplyAlpha: "none", colorSpaceConversion: "none" });
        return new THREE.TextureSource(await loader.loadAsync(url));
      }
      return new THREE.TextureSource(await new THREE.ImageLoader().loadAsync(url));
    },
  };
}

/** The client's one instance: every model loader registers with it. */
export const modelHd: ModelHd = createModelHd(browserLoaders());
