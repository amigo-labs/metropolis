// How the client samples a texture: one rule for everything the original
// draws, one for Metropolis' HD option.
//
// The original (docs/specs/fcop-fidelity.md G3): its display options'
// "Filtering" box is checked by default and sent as THRASH state 7 for every
// draw but the font's; `d3da.dll` turns state 7 into TEXTUREMAG / TEXTUREMIN
// LINEAR (RE M3-OO). So a retail accelerated frame is bilinear, without
// mipmaps and without anisotropy — terrain, models, decals and effects alike.
// (Its software renderer point-samples; the accelerated path is the one
// adopted.) The texels must be at the original's own resolution for this to
// read as it did: bilinear over an upscaled copy is close to point sampling.
//
// A model's alpha is a per-texel code (render/fcopModel.ts: the key 0, bit 15
// at 128, solid 255) cut by alpha tests at 0.25 and 0.75. Filtered, it ramps
// across a texel boundary, so a cut-out's edge is cut half a texel in and a
// half face's edge blends over that half texel, as the hardware's filtered
// alpha did.
//
// HD is Metropolis' own (ADR-005: an option, never the default): an x4 upscale
// wants its mipmaps, trilinear, and anisotropy for the ground at a grazing
// angle.

import * as THREE from "three";

/** Anisotropy of the HD option; the driver caps it at what it supports. */
export const HD_ANISOTROPY = 8;

/** The original's sampler, THRASH state 7: bilinear, no mipmaps. */
export function sampleAsOriginal(texture: THREE.Texture): void {
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.anisotropy = 1;
  texture.needsUpdate = true;
}

/** The HD option's sampler: trilinear over its mipmaps, with anisotropy. */
export function sampleAsHd(texture: THREE.Texture): void {
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = HD_ANISOTROPY;
  texture.needsUpdate = true;
}
