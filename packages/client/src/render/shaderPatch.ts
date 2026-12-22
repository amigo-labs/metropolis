// Patches on three's built-in materials that add up instead of replacing each
// other.

import type * as THREE from "three";

/**
 * Chains a shader patch onto whatever patch `material` already has (the
 * team offset, the X1's pose), and keys the program by both.
 */
export function chainPatch(
  material: THREE.Material,
  key: string,
  patch: (shader: THREE.WebGLProgramParametersWithUniforms) => void,
): void {
  const before = material.onBeforeCompile;
  const keys = [...((material.userData.patchKeys as string[] | undefined) ?? []), key];
  material.userData.patchKeys = keys;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    patch(shader);
  };
  const programKey = keys.join("+");
  material.customProgramCacheKey = () => programKey;
}
