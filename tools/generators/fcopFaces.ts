// The map from a Cobj's exported triangles back to its primitives.
//
// The RE's object glbs are triangle soup, a quad split in two (obj_mesh.py
// QUAD_SPLIT, wound back by FLIP_WINDING), and carry no map back to the 3DQL.
// The original breaks, tests and flies a primitive whole, so the builds that
// need one (gen:x1 for the skeleton shatter, gen:paunits for the faces
// shatter) read the Cobj's 3DQL and 4DVL out of the mission container and pair
// the glb's triangles back to their primitives by the corners' positions -- a
// quad's two halves, emitted one after the other, or a triangle.

/** A Cobj's 3DQL and the 4DVL its glb was built from. */
export interface CobjFaces {
  /** Per 3DQL primitive: its arm (op1 & 7) and its four vertex slots. */
  readonly prims: readonly (readonly [number, number, number, number, number])[];
  /** The 4DVL of the lowest frame id, raw int16 (x, y, z): obj_mesh.build_mesh's frame. */
  readonly verts: readonly (readonly [number, number, number])[];
}

/** obj_mesh.py's arms: 3 a triangle (1 and 2 its unused variants), 4 a quad. */
const PRIM_QUAD = 4;
const TRI_ARMS = [1, 2, 3];
/**
 * The corners of the triangles obj_mesh.build_mesh emits for a primitive, in
 * order: QUAD_SPLIT ((0, 1, 3), (2, 3, 1)) and a triangle's (0, 1, 2), each
 * reversed by FLIP_WINDING.
 */
const QUAD_TRIS = [3, 1, 0, 1, 3, 2] as const;
const TRI_TRIS = [2, 1, 0] as const;

function tagAt(b: Uint8Array, at: number): string {
  return String.fromCharCode(b[at + 3], b[at + 2], b[at + 1], b[at]);
}

/** A Cobj's 3DQL primitives and the 4DVL of its lowest frame id (obj_mesh.parse_3dql, parse_vec_frame). */
export function readCobjFaces(blob: Uint8Array): CobjFaces {
  const view = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  let prims: [number, number, number, number, number][] | null = null;
  let verts: [number, number, number][] | null = null;
  let frame = Number.POSITIVE_INFINITY;
  let pos = 0;
  while (pos + 8 <= blob.length) {
    const tag = tagAt(blob, pos);
    const size = view.getUint32(pos + 4, true);
    if (size < 8 || pos + size > blob.length) break;
    const off = pos + 8;
    if (tag === "3DQL") {
      const count = view.getUint32(off + 4, true);
      if (8 + count * 12 !== size - 8)
        throw new Error(`3DQL: ${count} records in ${size - 8} bytes`);
      prims = [];
      for (let i = 0; i < count; i++) {
        const q = off + 8 + i * 12;
        prims.push([blob[q + 1] & 7, blob[q + 4], blob[q + 5], blob[q + 6], blob[q + 7]]);
      }
    } else if (tag === "4DVL") {
      const id = view.getUint32(off, true);
      if (id < frame) {
        frame = id;
        const count = view.getUint32(off + 4, true);
        verts = [];
        for (let i = 0; i < count; i++) {
          const v = off + 8 + i * 8;
          verts.push([
            view.getInt16(v, true),
            view.getInt16(v + 2, true),
            view.getInt16(v + 4, true),
          ]);
        }
      }
    }
    pos += size;
  }
  if (!prims || !verts) throw new Error("no 3DQL or no 4DVL chunk");
  return { prims, verts };
}

/**
 * Pairs a glb's triangles back to `set`'s primitives by their corners'
 * positions (`_to_world`: int16 / 512, x negated). A quad's two halves are
 * emitted one after the other, so a quad is two consecutive triangles matching
 * its six corners; a triangle its three. Each primitive is taken once, the
 * first unused one that matches; every triangle must find one and, at
 * `finish`, every face must have been found, else the build stops.
 */
export function faceMatcher(
  set: CobjFaces,
  what: string,
): {
  /** Per vertex of an unindexed triangle list, the 3DQL index of its face. */
  match(position: ArrayLike<number>, vertices: number): Uint16Array;
  finish(): void;
} {
  const P = (v: number): string => {
    const r = set.verts[v];
    if (!r) throw new Error(`${what}: the 4DVL has no vertex ${v}`);
    return `${Math.fround(-r[0] / 512)},${Math.fround(r[1] / 512)},${Math.fround(r[2] / 512)}`;
  };
  const key = (corners: string[]): string => corners.join(";");
  // Each face's corner sequence, keyed; the 3DQL indices that have it, in order.
  const byKey = new Map<string, number[]>();
  let faces = 0;
  set.prims.forEach(([arm, ...v], i) => {
    const order = arm === PRIM_QUAD ? QUAD_TRIS : TRI_ARMS.includes(arm) ? TRI_TRIS : null;
    if (!order) return;
    faces++;
    const k = key(order.map((c) => P(v[c])));
    const list = byKey.get(k);
    if (list) list.push(i);
    else byKey.set(k, [i]);
  });
  let found = 0;
  return {
    match(position, vertices) {
      if (vertices % 3 !== 0) throw new Error(`${what}: ${vertices} vertices are no triangles`);
      const at = (vertex: number): string => {
        const o = vertex * 3;
        return `${position[o]},${position[o + 1]},${position[o + 2]}`;
      };
      const out = new Uint16Array(vertices);
      const tris = vertices / 3;
      for (let t = 0; t < tris;) {
        let span = 0;
        let face = -1;
        for (const n of [2, 1]) {
          if (t + n > tris) continue;
          const corners: string[] = [];
          for (let c = 0; c < n * 3; c++) corners.push(at(t * 3 + c));
          const list = byKey.get(key(corners));
          if (list && list.length > 0) {
            face = list.shift() as number;
            span = n;
            break;
          }
        }
        if (span === 0) throw new Error(`${what}: triangle ${t} is no face of the 3DQL`);
        out.fill(face, t * 3, (t + span) * 3);
        found++;
        t += span;
      }
      return out;
    },
    finish() {
      if (found !== faces)
        throw new Error(`${what}: ${found} faces in the glb, ${faces} in its 3DQL`);
    },
  };
}

/** One primitive of a glb as the match reads it. */
export interface GlbPrimitive {
  /** `material.extras.fcop.standin`: the RE's stand-in for the facers, no face of the 3DQL. */
  readonly standin: boolean;
  readonly indexed: boolean;
  /** POSITION, three floats a vertex. */
  readonly position: Float32Array;
}

/** A glb's primitives in file order (mesh by mesh), with their POSITION. */
export function glbPrimitives(glb: Uint8Array, what: string): GlbPrimitive[] {
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  if (view.getUint32(0, true) !== 0x46546c67) throw new Error(`${what}: not a glb`);
  const jsonLength = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLength))) as {
    meshes?: {
      primitives: { attributes: Record<string, number>; indices?: number; material?: number }[];
    }[];
    materials?: { extras?: { fcop?: { standin?: boolean } } }[];
    accessors: {
      bufferView: number;
      byteOffset?: number;
      componentType: number;
      count: number;
      type: string;
    }[];
    bufferViews: { byteOffset?: number; byteStride?: number }[];
  };
  const bin = 20 + jsonLength + 8;
  const out: GlbPrimitive[] = [];
  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives) {
      const a = json.accessors[prim.attributes.POSITION];
      const bv = json.bufferViews[a.bufferView];
      if (a.componentType !== 5126 || a.type !== "VEC3" || (bv.byteStride ?? 12) !== 12)
        throw new Error(`${what}: POSITION is not packed float32 VEC3`);
      const start = bin + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
      const position = new Float32Array(a.count * 3);
      for (let i = 0; i < position.length; i++) position[i] = view.getFloat32(start + i * 4, true);
      out.push({
        standin: json.materials?.[prim.material ?? -1]?.extras?.fcop?.standin === true,
        indexed: prim.indices !== undefined,
        position,
      });
    }
  }
  return out;
}

/**
 * Per primitive of `glb`, per triangle, the 3DQL index of its face; null for a
 * stand-in primitive. The glb must be the RE's unindexed export of `cobj`.
 */
export function glbFaceMap(glb: Uint8Array, cobj: Uint8Array, what: string): (number[] | null)[] {
  const matcher = faceMatcher(readCobjFaces(cobj), what);
  const out = glbPrimitives(glb, what).map((prim) => {
    if (prim.standin) return null;
    if (prim.indexed) throw new Error(`${what}: an indexed primitive`);
    const perVertex = matcher.match(prim.position, prim.position.length / 3);
    const perTriangle: number[] = [];
    for (let v = 0; v < perVertex.length; v += 3) perTriangle.push(perVertex[v]);
    return perTriangle;
  });
  matcher.finish();
  return out;
}
