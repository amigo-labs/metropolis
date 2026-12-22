// Stage 4: textured map render path. Loads the .glb built from the FCOP Til data
// (private RE pipeline) and adds it to the arena group. Init-time only; GLTFLoader
// is async, so the .then() fills the (initially empty) group once loaded.
import type { MapData } from "@metropolis/sim";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { flashLit } from "./fx/lights";
import { MAP_ALIGN } from "./mapAlign.generated";
import { chunkMapMesh } from "./mapChunks";
import { fetchPackedGlb } from "./packedGlb";
import { sampleAsHd, sampleAsOriginal } from "./sampling";
import { TEX_VARIANTS } from "./texVariants";

/** The atlas every arena .glb names; the client reads a variant's file for it. */
const GLB_ATLAS = "atlas.png";

/** A loader that reads `file` wherever the .glb names its atlas. */
function atlasLoader(file: string): GLTFLoader {
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) =>
    url.endsWith(`/${GLB_ATLAS}`) ? `${url.slice(0, -GLB_ATLAS.length)}${file}` : url,
  );
  return new GLTFLoader(manager);
}

/**
 * One loader per atlas variant (texVariants.ts; one pack layout, so the UVs
 * hold). The HD atlas ships as lossless WebP, the same pixels at about 70 % of
 * the PNG. Classic is the default, and reading it here spares the 1-6 MB HD
 * atlas a Classic player would otherwise download and see flash up before the
 * switch.
 */
const loader = atlasLoader(TEX_VARIANTS.hd);
const classicLoader = atlasLoader(TEX_VARIANTS.original);

/**
 * Loads the textured map mesh for `map.id` into `group`. When no asset exists
 * for the map (assets live outside this repo), warns and calls `onMissing` so
 * the caller can build the greybox terrain instead of leaving the world empty.
 * The .glb is authored origin-centered; this loader translates it by the
 * committed per-map offset (render/mapAlign.generated.ts) so it lines up with
 * the greybox/collision frame.
 *
 * `onMaterials` (optional) receives every MeshStandardMaterial of the loaded
 * mesh once — the texture-variant switcher (render/texVariants.ts) uses it to
 * swap material.map at runtime. `classic` loads the mesh with the Classic atlas
 * in place of the HD one; the switcher is told which one it got.
 */
export function loadMapMesh(
  map: MapData,
  group: THREE.Group,
  onMissing?: () => void,
  onMaterials?: (materials: THREE.MeshStandardMaterial[]) => void,
  cancelled?: () => boolean,
  classic = false,
): void {
  const url = `/models/${map.id}/${map.id}.glb`;
  const gltfLoader = classic ? classicLoader : loader;
  // A production build ships the mesh gzip-packed (scripts/packModels.ts); the
  // dev server serves public/ as it is. The mesh's textures are files beside
  // it, so the parse is told its folder.
  const loading = import.meta.env.PROD
    ? fetchPackedGlb(url).then((glb) => gltfLoader.parseAsync(glb, `/models/${map.id}/`))
    : gltfLoader.loadAsync(url);
  loading.then(
    (gltf) => {
      // A preview swap can outrun this load: the group is already out of the
      // scene and disposed, so attaching (or arming onMaterials for the wrong
      // map) would leak GPU memory into a dead tree. Dispose what was parsed.
      if (cancelled?.()) {
        disposeSubtree(gltf.scene);
        return;
      }
      const materials: THREE.MeshStandardMaterial[] = [];
      gltf.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        // mesh.material may be an array, and materials other than
        // MeshStandardMaterial have no .map — handle both so the sampler tweak
        // and the onMaterials contract stay sound for any asset.
        const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of list) {
          const mat = m as THREE.MeshStandardMaterial;
          if (!mat.isMeshStandardMaterial) continue;
          materials.push(mat);
          flashLit(mat);
          const tex = mat.map;
          // Classic samples as the original does, HD with its mipmaps and
          // anisotropy (render/sampling.ts); the glTF's own sampler is HD's.
          if (tex) (classic ? sampleAsOriginal : sampleAsHd)(tex);
        }
        mesh.receiveShadow = true; // the units' (render/unitShadows.ts)
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
      });
      // Alignment: the .glb is authored in the extractor's origin-centered
      // frame (bbox straddles 0), while the sim/greybox/markers live in
      // [0, extent]. The offset is NOT derivable from the bounds at runtime:
      // the FCOP grid is padded on its short axis, so the apron is asymmetric
      // (bbox-centering lands ~8 cells off), and the mesh covers only the real
      // region, so its min corner is one Til east of grid cell 0. glb Y is
      // already in the sim's height frame, so Y must stay untranslated — the
      // old `-box.min.y` floated the art metres above the collision surface.
      // tools/generators/genMapAlign.ts measures the truth per map by
      // correlating mesh vertices against MapData.heights; we just apply it.
      gltf.scene.updateMatrixWorld(true);
      const align = MAP_ALIGN[map.id];
      // Init-time, so the Box3 allocation is fine. It is the drift guard: a
      // regenerated .glb with different bounds must never be placed silently.
      const box = new THREE.Box3().setFromObject(gltf.scene);
      if (align === undefined) {
        console.warn(
          `[meshMap] no alignment record for "${map.id}" — falling back to the ` +
            "min-corner + one-Til rule; run `bun run gen:mapalign` to measure it",
        );
        gltf.scene.position.set(-box.min.x + 16 * map.cellSize, 0, -box.min.z);
      } else {
        const drift = Math.max(
          Math.abs(box.min.x - align.minX),
          Math.abs(box.min.y - align.minY),
          Math.abs(box.min.z - align.minZ),
          Math.abs(box.max.x - align.maxX),
          Math.abs(box.max.y - align.maxY),
          Math.abs(box.max.z - align.maxZ),
        );
        if (drift > 1e-3) {
          console.error(
            `[meshMap] ${map.id}.glb bounds drifted ${drift.toFixed(3)} from the ` +
              "measured alignment — re-run `bun run gen:mapalign`",
          );
        }
        gltf.scene.position.set(align.x, align.y, align.z);
      }
      gltf.scene.matrixAutoUpdate = false;
      gltf.scene.updateMatrix();
      // The drift guard above measured the mesh whole; now cut it into tiles
      // the renderer can cull and draw nearest first (render/mapChunks.ts).
      const whole: THREE.Mesh[] = [];
      gltf.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) whole.push(obj as THREE.Mesh);
      });
      for (const mesh of whole) {
        windWithNormals(mesh.geometry);
        chunkMapMesh(mesh);
      }
      gltf.scene.updateMatrixWorld(true);
      group.add(gltf.scene);
      if (materials.length > 0) onMaterials?.(materials);
    },
    () => {
      if (cancelled?.()) return;
      console.warn(`[meshMap] no mesh asset at ${url}, falling back to greybox terrain`);
      onMissing?.();
    },
  );
}

/**
 * Turns every triangle wound against its own normals. The extractor's arenas
 * are, all of them: their materials are double-sided, so a triangle seen from
 * its normals' side counted as seen from behind, the renderer turned the normal
 * away, and neither directional light nor a shadow reached a single floor.
 */
export function windWithNormals(geometry: THREE.BufferGeometry): void {
  const index = geometry.index;
  const p = geometry.getAttribute("position");
  const n = geometry.getAttribute("normal");
  if (!index || !p || !n) return;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const normal = new THREE.Vector3();
  for (let i = 0; i < index.count; i += 3) {
    const [ia, ib, ic] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    a.fromBufferAttribute(p, ia);
    b.fromBufferAttribute(p, ib).sub(a);
    c.fromBufferAttribute(p, ic).sub(a);
    normal.fromBufferAttribute(n, ia);
    if (b.cross(c).dot(normal) >= 0) continue;
    index.setX(i + 1, ic);
    index.setX(i + 2, ib);
  }
  index.needsUpdate = true;
}

/**
 * Frees every geometry, material and texture under `root` (stale loads).
 * All MeshStandardMaterial texture slots are covered, not just `map`: the
 * FCOP pipeline happens to emit baseColor-only materials today, but this
 * helper is the generic half of the cancellation path and must not leak the
 * day an asset ships a normal or emissive map. Double-dispose of a texture
 * shared between slots/materials is safe (three no-ops on disposed).
 */
export function disposeSubtree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of list) {
      const mat = m as THREE.MeshStandardMaterial;
      mat.map?.dispose();
      mat.normalMap?.dispose();
      mat.roughnessMap?.dispose();
      mat.metalnessMap?.dispose();
      mat.aoMap?.dispose();
      mat.emissiveMap?.dispose();
      mat.alphaMap?.dispose();
      mat.dispose();
    }
  });
}
