/** Saves are JSON, gzipped where the browser can do it (about 5x smaller). */
export type Packed = Blob | string;
export async function pack(v: unknown): Promise<Packed> {
  const s = JSON.stringify(v);
  if (typeof CompressionStream === 'undefined') return s;
  try {
    const buf = await new Response(new Blob([s]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
    return new Blob([buf], { type: 'application/gzip' });
  } catch {
    return s;
  }
}
export async function unpack(p: Packed | ArrayBuffer): Promise<unknown> {
  if (typeof p === 'string') return JSON.parse(p);
  const buf = p instanceof ArrayBuffer ? p : await p.arrayBuffer();
  const b = new Uint8Array(buf);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(b));
  const txt = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return JSON.parse(txt);
}
export const sizeOf = (p: Packed): number => (typeof p === 'string' ? p.length : p.size);
