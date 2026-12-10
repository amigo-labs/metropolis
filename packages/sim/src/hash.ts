// 32-bit FNV-1a over canonical sim state bytes. Byte order of multi-byte
// fields is the platform's typed-array order; all supported targets
// (V8/JSC/SpiderMonkey on x86-64 and ARM64) are little-endian, and the golden
// replay tests would catch a big-endian outlier immediately.

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

export function fnv1aInit(): number {
  return FNV_OFFSET_BASIS;
}

/** FNV_PRIME ** 4 mod 2^32: what four zero bytes do to the hash at once. */
const FNV_PRIME_4 = Math.imul(Math.imul(FNV_PRIME, FNV_PRIME), Math.imul(FNV_PRIME, FNV_PRIME));

/**
 * FNV_PRIME_4 ** n mod 2^32 for n in [0, ZERO_RUN_MAX]: a run of n zero words
 * is one multiplication.
 */
const ZERO_RUN_MAX = 1024;
const ZERO_RUN_POW = new Int32Array(ZERO_RUN_MAX + 1);
ZERO_RUN_POW[0] = 1;
for (let n = 1; n <= ZERO_RUN_MAX; n++) {
  ZERO_RUN_POW[n] = Math.imul(ZERO_RUN_POW[n - 1], FNV_PRIME_4);
}

/**
 * Folds bytes[start..end) into the running hash h.
 *
 * The accumulator stays a signed int32 inside the loop and turns unsigned once
 * at the end: `Math.imul` and `^` only ever see the low 32 bits, so the result
 * is the same, and the engines keep an int32 in a register where an unsigned
 * value past 2^31 becomes a double.
 */
export function fnv1aBytes(h: number, bytes: Uint8Array, start: number, end: number): number {
  let acc = h | 0;
  for (let i = start; i < end; i++) {
    acc = Math.imul(acc ^ bytes[i], FNV_PRIME);
  }
  return acc >>> 0;
}

/**
 * fnv1aBytes over a buffer that is mostly zero (the entity store, whose slots
 * past the live ids are never written): `words` is an Int32Array over the same
 * memory as `bytes`, both starting at the buffer's byte 0. Folding a zero byte
 * is `h * FNV_PRIME`, so a run of zero words is one multiplication by a power
 * from the table; a word with any bit set goes through byte by byte, in
 * address order, which keeps the result independent of the byte order and
 * bit-identical to fnv1aBytes(h, bytes, 0, end).
 */
export function fnv1aSparse(h: number, bytes: Uint8Array, words: Int32Array, end: number): number {
  let acc = h | 0;
  const wordEnd = end >>> 2;
  let w = 0;
  while (w < wordEnd) {
    if (words[w] === 0) {
      let run = w + 1;
      while (run < wordEnd && words[run] === 0) run++;
      let n = run - w;
      while (n > ZERO_RUN_MAX) {
        acc = Math.imul(acc, ZERO_RUN_POW[ZERO_RUN_MAX]);
        n -= ZERO_RUN_MAX;
      }
      acc = Math.imul(acc, ZERO_RUN_POW[n]);
      w = run;
    } else {
      const i = w << 2;
      acc = Math.imul(acc ^ bytes[i], FNV_PRIME);
      acc = Math.imul(acc ^ bytes[i + 1], FNV_PRIME);
      acc = Math.imul(acc ^ bytes[i + 2], FNV_PRIME);
      acc = Math.imul(acc ^ bytes[i + 3], FNV_PRIME);
      w++;
    }
  }
  for (let i = wordEnd << 2; i < end; i++) {
    acc = Math.imul(acc ^ bytes[i], FNV_PRIME);
  }
  return acc >>> 0;
}

/** Folds one unsigned 32-bit value (little-endian byte order) into h. */
export function fnv1aU32(h: number, v: number): number {
  let acc = h | 0;
  acc = Math.imul(acc ^ (v & 0xff), FNV_PRIME);
  acc = Math.imul(acc ^ ((v >>> 8) & 0xff), FNV_PRIME);
  acc = Math.imul(acc ^ ((v >>> 16) & 0xff), FNV_PRIME);
  acc = Math.imul(acc ^ ((v >>> 24) & 0xff), FNV_PRIME);
  return acc >>> 0;
}

/** Scratch for fnv1aF32: one float's bits, no allocation per call. */
const F32_SCRATCH = new Float32Array(1);
const F32_BITS = new Uint32Array(F32_SCRATCH.buffer);

/** Folds a number, rounded to float32, into h by its bit pattern. */
export function fnv1aF32(h: number, v: number): number {
  F32_SCRATCH[0] = v;
  return fnv1aU32(h, F32_BITS[0]);
}
