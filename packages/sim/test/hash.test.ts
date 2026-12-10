import { describe, expect, test } from "bun:test";
import { fnv1aBytes, fnv1aInit, fnv1aSparse, fnv1aU32 } from "../src/hash";

/** FNV-1a as the reference states it, on BigInt so nothing can overflow. */
function reference(bytes: Uint8Array, end: number): number {
  let h = 0x811c9dc5n;
  for (let i = 0; i < end; i++) {
    h = ((h ^ BigInt(bytes[i])) * 0x01000193n) & 0xffffffffn;
  }
  return Number(h);
}

/** Deterministic filler (mulberry32), so a failure reproduces. */
function prng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
}

describe("fnv1a", () => {
  test("the published test vectors", () => {
    const text = (s: string) => new TextEncoder().encode(s);
    expect(fnv1aBytes(fnv1aInit(), text(""), 0, 0)).toBe(0x811c9dc5);
    expect(fnv1aBytes(fnv1aInit(), text("a"), 0, 1)).toBe(0xe40c292c);
    expect(fnv1aBytes(fnv1aInit(), text("foobar"), 0, 6)).toBe(0xbf9cf968);
  });

  test("a u32 folds as its four bytes, low byte first", () => {
    const bytes = new Uint8Array([0xef, 0xbe, 0xad, 0xde]);
    expect(fnv1aU32(fnv1aInit(), 0xdeadbeef)).toBe(fnv1aBytes(fnv1aInit(), bytes, 0, 4));
  });

  test("the sparse walk equals the byte walk on every mix of zero runs", () => {
    const next = prng(0x5eed);
    // Long enough for a zero run past the power table (1024 words).
    const buffer = new ArrayBuffer(24000);
    const bytes = new Uint8Array(buffer);
    const words = new Int32Array(buffer);
    for (let round = 0; round < 60; round++) {
      bytes.fill(0);
      // round 0 stays all zero; later rounds scatter islands of data.
      const islands = round === 0 ? 0 : 1 + (next() % 40);
      for (let k = 0; k < islands; k++) {
        const at = next() % bytes.length;
        const length = 1 + (next() % (round % 2 === 0 ? 9 : 600));
        for (let i = at; i < Math.min(bytes.length, at + length); i++) bytes[i] = next() & 0xff;
      }
      // Ends that are and are not a multiple of 4, and the empty one.
      for (const end of [0, 1, 3, 4, 4099, 16385, 23998, 24000]) {
        const want = reference(bytes, end);
        expect(fnv1aBytes(fnv1aInit(), bytes, 0, end)).toBe(want);
        expect(fnv1aSparse(fnv1aInit(), bytes, words, end)).toBe(want);
      }
    }
  });

  test("the sparse walk carries a running hash on", () => {
    const buffer = new ArrayBuffer(64);
    const bytes = new Uint8Array(buffer);
    bytes[5] = 7;
    bytes[40] = 0xff;
    const h = fnv1aU32(fnv1aInit(), 123456789);
    expect(fnv1aSparse(h, bytes, new Int32Array(buffer), 64)).toBe(fnv1aBytes(h, bytes, 0, 64));
  });
});
