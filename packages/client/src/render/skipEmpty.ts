// Keeps the renderer off the objects that have nothing to draw this frame.
//
// Every effect class and every unit bucket is a preallocated mesh that lives
// in the scene for the whole match (renderer rule 3), and most of them are
// empty most of the time: an InstancedMesh with no instance, a ribbon mesh with
// an empty draw range. three does not look at either: it puts each one on the
// render list, sorts it, binds its program, refreshes its uniforms and its
// vertex array, and only then finds that it draws nothing. In a quiet frame
// that was a third of all render items.
//
// `skipEmptyDraws` walks the scene before a render and takes those objects off
// the camera's layer, which is three's own test for "not drawn by this camera"
// (their children are still visited). It does not touch `visible`, which the
// classes use for their own purposes. Nothing here allocates.

import type { BufferGeometry, InstancedMesh, Object3D } from "three";

interface Drawn extends Object3D {
  isMesh?: boolean;
  isPoints?: boolean;
  isLine?: boolean;
  isInstancedMesh?: boolean;
  geometry: BufferGeometry;
}

/** The layer every camera of the client sees (three's default). */
const DRAWN = 1;

/**
 * Before `renderer.render(root, …)`: every mesh, line or point cloud under
 * `root` with no instance or an empty draw range leaves the cameras' layer for
 * this render, and returns to it as soon as it has something to draw.
 */
export function skipEmptyDraws(root: Object3D): void {
  const children = root.children;
  for (let i = 0; i < children.length; i++) {
    const o = children[i] as Drawn;
    // three does not descend into an invisible object either.
    if (!o.visible) continue;
    if (o.isMesh === true || o.isPoints === true || o.isLine === true) {
      const empty =
        (o.isInstancedMesh === true && (o as unknown as InstancedMesh).count === 0) ||
        o.geometry.drawRange.count === 0;
      o.layers.mask = empty ? 0 : DRAWN;
    }
    if (o.children.length > 0) skipEmptyDraws(o);
  }
}
