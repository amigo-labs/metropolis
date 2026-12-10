// Reads an arena mesh the build gzip-packed (scripts/packModels.ts): the bytes of
// `<url>.gz`, inflated with the browser's DecompressionStream.

/** gzip's two magic bytes. */
const GZIP_0 = 0x1f;
const GZIP_1 = 0x8b;
/** "glTF", the first four bytes of a .glb. */
const GLB_MAGIC = [0x67, 0x6c, 0x54, 0x46] as const;

function isGlb(bytes: Uint8Array): boolean {
  return GLB_MAGIC.every((b, i) => bytes[i] === b);
}

/**
 * The .glb inside what `<url>.gz` answered with. Inflates gzip; takes a .glb
 * as it is, which is what arrives when a server labelled the file
 * `Content-Encoding: gzip` and the browser inflated it already. Rejects on
 * anything else — a missing file answered with the app's HTML, for one.
 */
export async function unpackGlb(data: ArrayBuffer): Promise<ArrayBuffer> {
  const head = new Uint8Array(data, 0, Math.min(4, data.byteLength));
  if (isGlb(head)) return data;
  if (head[0] !== GZIP_0 || head[1] !== GZIP_1) throw new Error("neither gzip nor a .glb");
  const inflated = await new Response(
    new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
  if (!isGlb(new Uint8Array(inflated, 0, Math.min(4, inflated.byteLength)))) {
    throw new Error("the packed file holds no .glb");
  }
  return inflated;
}

/** Fetches `<url>.gz` and returns the .glb it holds. */
export async function fetchPackedGlb(url: string): Promise<ArrayBuffer> {
  const res = await fetch(`${url}.gz`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await unpackGlb(await res.arrayBuffer());
}
