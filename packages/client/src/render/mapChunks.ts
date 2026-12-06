// The arena mesh cut into tiles, so a frame draws the part the camera sees.
//
// An arena .glb is one mesh of 90,000 to 240,000 triangles spanning the whole
// map. Drawn as one object it is never culled: every vertex is transformed and
// every triangle clipped each frame, wherever the camera looks, and its faces
// reach the depth buffer in file order. Cut into tiles on a grid in the ground
// plane, three culls the tiles outside the frustum and draws the rest nearest
// first, so a wall in front rejects what stands behind it before it is shaded.
//
// Nothing about the picture changes: every triangle keeps its vertices, its
// material and its place among the triangles of its tile. Init-time only; the
// tiles are plain static meshes with `matrixAutoUpdate` off.

import * as THREE from "three";

/** A tile's edge in the mesh's own units (metres): about a sixth of an arena's short side. */
export const MAP_CHUNK_SIZE = 32;

/** A mesh under this many triangles is left whole. */
const MIN_TRIANGLES = 4096;

/**
 * Replaces `mesh` in its parent by one mesh per occupied tile of a
 * `size`-metre grid over its local xz plane; a triangle belongs to the tile of
 * its centroid. Returns the tiles, or `[mesh]` untouched when it is small,
 * blended (its faces are sorted as one object), or of several materials.
 */
export function chunkMapMesh(mesh: THREE.Mesh, size = MAP_CHUNK_SIZE): THREE.Mesh[] {
  const geometry = mesh.geometry;
  const material = mesh.material;
  const position = geometry.getAttribute("position") as THREE.BufferAttribute | undefined;
  const parent = mesh.parent;
  if (!position || !parent || Array.isArray(material) || material.transparent) return [mesh];
  if (geometry.morphAttributes.position || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return [mesh];
  const index = geometry.getIndex();
  const triangles = Math.floor((index ? index.count : position.count) / 3);
  if (triangles < MIN_TRIANGLES) return [mesh];
  const corner = (t: number, k: number): number => (index ? index.getX(t * 3 + k) : t * 3 + k);

  // Each tile's triangles, in the mesh's own order.
  const tiles = new Map<string, number[]>();
  for (let t = 0; t < triangles; t++) {
    const a = corner(t, 0);
    const b = corner(t, 1);
    const c = corner(t, 2);
    const cx = (position.getX(a) + position.getX(b) + position.getX(c)) / 3;
    const cz = (position.getZ(a) + position.getZ(b) + position.getZ(c)) / 3;
    const key = `${Math.floor(cx / size)},${Math.floor(cz / size)}`;
    const list = tiles.get(key);
    if (list) list.push(t);
    else tiles.set(key, [t]);
  }
  if (tiles.size < 2) return [mesh];

  const names = Object.keys(geometry.attributes);
  const out: THREE.Mesh[] = [];
  const at = parent.children.indexOf(mesh);
  for (const [key, list] of tiles) {
    // The tile's own vertices, in first-use order, and its triangles on them.
    const remap = new Map<number, number>();
    const from: number[] = [];
    const indices = new Uint32Array(list.length * 3);
    list.forEach((t, i) => {
      for (let k = 0; k < 3; k++) {
        const v = corner(t, k);
        let to = remap.get(v);
        if (to === undefined) {
          to = from.length;
          remap.set(v, to);
          from.push(v);
        }
        indices[i * 3 + k] = to;
      }
    });
    const tile = new THREE.BufferGeometry();
    for (const name of names) {
      const source = geometry.getAttribute(name) as THREE.BufferAttribute;
      const n = source.itemSize;
      const array = new (source.array.constructor as new (length: number) => THREE.TypedArray)(
        from.length * n,
      );
      for (let i = 0; i < from.length; i++) {
        for (let c = 0; c < n; c++) array[i * n + c] = source.array[from[i] * n + c];
      }
      tile.setAttribute(name, new THREE.BufferAttribute(array, n, source.normalized));
    }
    tile.setIndex(
      from.length > 65535
        ? new THREE.BufferAttribute(indices, 1)
        : new THREE.BufferAttribute(Uint16Array.from(indices), 1),
    );
    tile.computeBoundingBox();
    tile.computeBoundingSphere();
    const part = new THREE.Mesh(tile, material);
    part.name = `${mesh.name || "map"}:${key}`;
    part.matrixAutoUpdate = false;
    part.matrix.copy(mesh.matrix);
    part.matrixWorld.copy(mesh.matrixWorld);
    part.renderOrder = mesh.renderOrder;
    part.layers.mask = mesh.layers.mask;
    part.castShadow = mesh.castShadow;
    part.receiveShadow = mesh.receiveShadow;
    part.userData = mesh.userData;
    out.push(part);
  }
  parent.remove(mesh);
  // Where the mesh was among its siblings.
  parent.children.splice(at, 0, ...out);
  for (const part of out) part.parent = parent;
  geometry.dispose();
  return out;
}
