// The units' shadows on the arena (docs/specs/unit-shadows.md, ADR-008):
// Metropolis' own, the original has none.
//
// The scene's key light draws the units into one shadow map; the arena's
// terrain (render/meshMap.ts) is lit by that light and so goes darker where a
// unit stands before it. Only units cast (`castShadow` on their meshes) and
// only the terrain receives, so nothing shadows itself and no bias is needed.
//
// The map covers a fixed square that follows the view. It moves by whole
// texels, or a standing unit's shadow would crawl along its edge as the camera
// moves. The light's position and target move together, so its direction, all a
// directional light is lit by, stays as it was.

import * as THREE from "three";

/** The covered square's half side, m: 24 m around the view's ground point and room. */
const HALF = 32;
/** Texels a side: about 3 cm each. */
const MAP_SIZE = 2048;
/** The farthest the view's ground point lies from the camera, m. */
const REACH = 40;
/** From the light to the point it aims at, m; the box is twice as deep. */
const DISTANCE = 80;
/** The blur of the edge, texels. */
const SOFTNESS = 3;

const eye = new THREE.Vector3();
const dir = new THREE.Vector3();

export class UnitShadows {
  /** Toward the light, and the shadow camera's right and up as `lookAt` makes them. */
  private readonly back = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();

  /** `light` shines from its position toward the origin and moves only by `aim`. */
  constructor(
    private readonly light: THREE.DirectionalLight,
    enabled: boolean,
  ) {
    this.back.copy(light.position).normalize();
    this.right.set(0, 1, 0).cross(this.back).normalize();
    this.up.copy(this.back).cross(this.right);
    const shadow = light.shadow;
    shadow.mapSize.set(MAP_SIZE, MAP_SIZE);
    shadow.radius = SOFTNESS;
    const cam = shadow.camera;
    cam.left = -HALF;
    cam.right = HALF;
    cam.top = HALF;
    cam.bottom = -HALF;
    cam.near = 1;
    cam.far = 2 * DISTANCE;
    cam.updateProjectionMatrix();
    light.castShadow = enabled;
  }

  get enabled(): boolean {
    return this.light.castShadow;
  }

  /** The Preferences switch, live: off frees the shadow map. */
  set enabled(on: boolean) {
    this.light.castShadow = on;
    if (on) return;
    this.light.shadow.map?.dispose();
    this.light.shadow.map = null;
  }

  /**
   * Before a frame is drawn: the map covers where `camera` looks, on the level
   * `ground`. The camera's world matrix is this frame's.
   */
  aim(camera: THREE.Camera, ground: number): void {
    if (!this.light.castShadow) return;
    const e = camera.matrixWorld.elements;
    eye.set(e[12], e[13], e[14]);
    dir.set(-e[8], -e[9], -e[10]).normalize();
    let t = dir.y < 0 ? (ground - eye.y) / dir.y : REACH;
    if (!(t >= 0 && t <= REACH)) t = REACH;
    eye.addScaledVector(dir, t);
    const texel = (2 * HALF) / MAP_SIZE;
    const r = eye.dot(this.right);
    const u = eye.dot(this.up);
    eye.addScaledVector(this.right, Math.round(r / texel) * texel - r);
    eye.addScaledVector(this.up, Math.round(u / texel) * texel - u);
    const target = this.light.target;
    target.position.copy(eye);
    target.updateMatrixWorld();
    this.light.position.copy(eye).addScaledVector(this.back, DISTANCE);
    this.light.updateMatrix();
  }
}
