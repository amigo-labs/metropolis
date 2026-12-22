// The arenas' triangles face the way their normals do once loaded
// (render/meshMap.ts windWithNormals): on a double-sided material a triangle
// wound against its normals is lit from the wrong side, and no light from above
// reached a floor.

import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { windWithNormals } from "../src/render/meshMap";

const MODELS = join(import.meta.dir, "..", "public", "models");
const arenas = readdirSync(MODELS).filter((id) => existsSync(join(MODELS, id, `${id}.glb`)));

/** The arena's one primitive, read out of the glb by hand: its atlas is not in it. */
function arenaGeometry(id: string): THREE.BufferGeometry {
  const file = readFileSync(join(MODELS, id, `${id}.glb`));
  const jsonLength = file.readUInt32LE(12);
  const gltf = JSON.parse(file.toString("utf8", 20, 20 + jsonLength));
  const start = 20 + jsonLength + 8;
  const array = (accessor: number, size: number): THREE.BufferAttribute => {
    const a = gltf.accessors[accessor];
    const from = start + (gltf.bufferViews[a.bufferView].byteOffset ?? 0) + (a.byteOffset ?? 0);
    const Type = ({ 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array } as const)[
      a.componentType as 5126 | 5125 | 5123
    ];
    const bytes = new Uint8Array(
      file.subarray(from, from + a.count * size * Type.BYTES_PER_ELEMENT),
    );
    return new THREE.BufferAttribute(new Type(bytes.buffer), size);
  };
  const prim = gltf.meshes[0].primitives[0];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", array(prim.attributes.POSITION, 3));
  g.setAttribute("normal", array(prim.attributes.NORMAL, 3));
  g.setIndex(array(prim.indices, 1));
  return g;
}

/** Triangles wound against their first corner's normal, and all of them. */
function against(g: THREE.BufferGeometry): [number, number] {
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const index = g.index as THREE.BufferAttribute;
  const [a, b, c, v] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  let wrong = 0;
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(p, index.getX(i));
    b.fromBufferAttribute(p, index.getX(i + 1)).sub(a);
    c.fromBufferAttribute(p, index.getX(i + 2)).sub(a);
    if (b.cross(c).dot(v.fromBufferAttribute(n, index.getX(i))) < 0) wrong++;
  }
  return [wrong, index.count / 3];
}

describe("arena winding", () => {
  test("every arena's faces are turned to their normals", () => {
    expect(arenas.length).toBe(6);
    for (const id of arenas) {
      const g = arenaGeometry(id);
      const [wound, count] = against(g);
      // What the loader is for: all of them come the wrong way round.
      expect(wound, id).toBeGreaterThan(count * 0.9);
      windWithNormals(g);
      expect(against(g), id).toEqual([0, count]);
      // Once right they stay.
      const once = (g.index as THREE.BufferAttribute).array.slice();
      windWithNormals(g);
      expect(Buffer.from((g.index as THREE.BufferAttribute).array.buffer)).toEqual(
        Buffer.from(once.buffer),
      );
    }
  });
});
