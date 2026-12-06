// Uploads of the buffers a frame rewrites.
//
// `attribute.needsUpdate = true` alone sends the WHOLE array to the GPU
// (WebGLAttributes.updateBuffer), and the dynamic buffers here are sized for
// the worst case: the ribbons' 32,768 vertices, every bucket's full instance
// capacity. A quiet frame used a few hundred bytes of them and uploaded 2.4 MB.
// `uploadUsed` sends the part that is drawn, and nothing when nothing is.
//
// Zero allocations in the frame loop: each attribute keeps one range object,
// made the first time it is uploaded and pushed again every frame (three empties
// `updateRanges` after the upload).

import type { BufferAttribute, InterleavedBufferAttribute } from "three";

interface Range {
  start: number;
  count: number;
}

const ranges = new WeakMap<BufferAttribute, Range>();

/**
 * Marks the first `items` items of `attribute` for upload: what the mesh draws
 * this frame (its instance count, its draw range's vertices). The rest of the
 * GPU buffer keeps whatever it held, which nothing reads. With no item nothing
 * is uploaded at all.
 */
export function uploadUsed(
  attribute: BufferAttribute | InterleavedBufferAttribute | null | undefined,
  items: number,
): void {
  if (!attribute || items <= 0) return;
  const a = attribute as BufferAttribute;
  let range = ranges.get(a);
  if (!range) {
    range = { start: 0, count: 0 };
    ranges.set(a, range);
  }
  const all = a.array.length;
  const count = items * a.itemSize;
  range.start = 0;
  range.count = count < all ? count : all;
  a.updateRanges.length = 0;
  a.updateRanges.push(range);
  a.needsUpdate = true;
}
