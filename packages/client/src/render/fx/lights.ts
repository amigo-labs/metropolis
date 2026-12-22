// The light the enhanced effects throw on the arena and its units
// (docs/specs/effect-light.md, ADR-008): a flash for every muzzle flash and
// explosion, six at most, added up per pixel by every material `flashLit`
// patched. Not three's own point lights: the units are drawn unlit (their
// light is the original's, render/fcopModel.ts), and a changing number of
// lights would recompile every program.
//
// One set of uniforms, shared by all of those materials and rewritten in place
// (AGENTS.md renderer rule 1). No shadows: a flash shines through a thin wall.

import type * as THREE from "three";
import { chainPatch } from "../shaderPatch";

/** Flashes lit at once: every surface pixel adds up all of them. */
export const FLASH_MAX = 6;

/** Fire's colour as linear light, at brightness 1. */
const RED = 1;
const GREEN = 0.52;
const BLUE = 0.2;

export const flashUniforms = {
  /** The first `count` entries below are lit. */
  fxFlashCount: { value: 0 },
  /** World position and reach in metres, four a flash. */
  fxFlashAt: { value: new Float32Array(FLASH_MAX * 4) },
  /** Linear light at the flash itself, three a flash. */
  fxFlashColour: { value: new Float32Array(FLASH_MAX * 3) },
};

export class FlashLights {
  private count = 0;
  /** x, y, z, reach. */
  private readonly at = new Float32Array(FLASH_MAX * 4);
  /** Brightness at the start, seconds in, seconds in all. */
  private readonly peak = new Float32Array(FLASH_MAX);
  private readonly age = new Float32Array(FLASH_MAX);
  private readonly life = new Float32Array(FLASH_MAX);

  private brightness(i: number): number {
    const left = 1 - this.age[i] / this.life[i];
    return this.peak[i] * left * left;
  }

  /** Lights a flash; with all lit, in the weakest one's place or not at all. */
  start(x: number, y: number, z: number, reach: number, brightness: number, life: number): void {
    let slot = this.count;
    if (slot < FLASH_MAX) this.count++;
    else {
      let least = Number.POSITIVE_INFINITY;
      for (let i = 0; i < FLASH_MAX; i++) {
        const strength = this.brightness(i) * this.at[i * 4 + 3];
        if (strength < least) {
          least = strength;
          slot = i;
        }
      }
      if (brightness * reach < least) return;
    }
    const o = slot * 4;
    this.at[o] = x;
    this.at[o + 1] = y;
    this.at[o + 2] = z;
    this.at[o + 3] = reach;
    this.peak[slot] = brightness;
    this.age[slot] = 0;
    this.life[slot] = life;
  }

  /** Ages every flash by the sim's `dt` seconds and hands them to the shaders. */
  update(dt: number): void {
    let i = 0;
    while (i < this.count) {
      this.age[i] += dt;
      if (this.age[i] < this.life[i]) {
        i++;
        continue;
      }
      // Its time is over: the last one takes its slot.
      const last = --this.count;
      this.at.copyWithin(i * 4, last * 4, last * 4 + 4);
      this.peak[i] = this.peak[last];
      this.age[i] = this.age[last];
      this.life[i] = this.life[last];
    }
    const colour = flashUniforms.fxFlashColour.value;
    for (let k = 0; k < this.count; k++) {
      const b = this.brightness(k);
      colour[k * 3] = b * RED;
      colour[k * 3 + 1] = b * GREEN;
      colour[k * 3 + 2] = b * BLUE;
    }
    flashUniforms.fxFlashAt.value.set(this.at);
    flashUniforms.fxFlashCount.value = this.count;
  }

  /** Puts every flash out. */
  clear(): void {
    this.count = 0;
    flashUniforms.fxFlashCount.value = 0;
  }
}

/** The world position, undone from the view: instancing and the poses are in it. */
const VERTEX = `#include <project_vertex>
	vFxWorld = ( mvPosition.xyz - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix );`;

/**
 * The face's own normal, out of the position: neither the arena's materials
 * nor the units' agree on one. It looks to the camera, as the side drawn does.
 */
const FRAGMENT = `if ( fxFlashCount > 0 ) {
		vec3 fxNormal = normalize( cross( dFdx( vFxWorld ), dFdy( vFxWorld ) ) );
		vec3 fxLight = vec3( 0.0 );
		for ( int i = 0; i < ${FLASH_MAX}; i ++ ) {
			if ( i >= fxFlashCount ) break;
			vec3 fxTo = fxFlashAt[ i ].xyz - vFxWorld;
			float fxFar = dot( fxTo, fxTo ) / ( fxFlashAt[ i ].w * fxFlashAt[ i ].w );
			if ( fxFar >= 1.0 ) continue;
			float fxFacing = max( dot( fxNormal, fxTo ) / max( length( fxTo ), 1e-3 ), 0.0 );
			fxLight += fxFlashColour[ i ] * ( fxFacing * ( 1.0 - fxFar ) * ( 1.0 - fxFar ) );
		}
		outgoingLight += diffuseColor.rgb * fxLight;
	}
	#include <opaque_fragment>`;

/** Lets the flashes light what `material` (three's Standard or Basic) draws. */
export function flashLit(material: THREE.Material): void {
  chainPatch(material, "fxLight", (shader) => {
    Object.assign(shader.uniforms, flashUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "varying vec3 vFxWorld;\nvoid main() {")
      .replace("#include <project_vertex>", VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        `uniform int fxFlashCount;
uniform vec4 fxFlashAt[ ${FLASH_MAX} ];
uniform vec3 fxFlashColour[ ${FLASH_MAX} ];
varying vec3 vFxWorld;
void main() {`,
      )
      .replace("#include <opaque_fragment>", FRAGMENT);
  });
}
