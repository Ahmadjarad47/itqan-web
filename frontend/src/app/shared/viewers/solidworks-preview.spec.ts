import { deflateSync } from 'three/examples/jsm/libs/fflate.module.js';
import { describe, expect, it } from 'vitest';
import { dibToBmp, extractSolidWorksPreview } from './solidworks-preview';

const SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const ENDOFCHAIN = 0xfffffffe;
const FREE = 0xffffffff;

/** A structurally valid PNG (CRCs are not real); `pad` bytes of payload make it bigger. */
function fakePng(pad = 20): Uint8Array {
  const chunk = (type: string, body: Uint8Array) => {
    const out = new Uint8Array(12 + body.length);
    new DataView(out.buffer).setUint32(0, body.length, false);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(body, 8);
    return out;
  };
  const ihdr = new Uint8Array(13);
  new DataView(ihdr.buffer).setUint32(0, 4, false);
  new DataView(ihdr.buffer).setUint32(4, 4, false);
  const idat = new Uint8Array(pad).map((_, i) => (i * 7) & 0xff);
  return join([new Uint8Array(SIG), chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', new Uint8Array(0))]);
}

function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function noise(length: number, seed = 1): Uint8Array {
  const out = new Uint8Array(length);
  let x = seed;
  for (let i = 0; i < length; i++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    out[i] = (x >> 16) & 0xff;
    // keep PNG signature starts out of the noise
    if (out[i] === 0x89) out[i] = 0x88;
  }
  return out;
}

async function bytesOf(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

/** Tiny CFB writer: 512-byte sectors, one FAT sector, one directory sector, one mini-FAT sector. */
function buildCfb(streams: { name: string; data: Uint8Array }[]): Uint8Array {
  const S = 512;
  const sectors: Uint8Array[] = [];
  const fat = new Uint32Array(128).fill(FREE);
  const alloc = (data: Uint8Array): number => {
    const count = Math.max(1, Math.ceil(data.length / S));
    const first = sectors.length;
    for (let i = 0; i < count; i++) {
      const sec = new Uint8Array(S);
      sec.set(data.subarray(i * S, (i + 1) * S));
      sectors.push(sec);
      fat[first + i] = i === count - 1 ? ENDOFCHAIN : first + i + 1;
    }
    return first;
  };
  sectors.push(new Uint8Array(S)); // 0: FAT (filled later)
  fat[0] = 0xfffffffd;
  sectors.push(new Uint8Array(S)); // 1: directory (filled later)
  fat[1] = ENDOFCHAIN;
  sectors.push(new Uint8Array(S)); // 2: mini FAT (filled later)
  fat[2] = ENDOFCHAIN;

  const mini = streams.filter((s) => s.data.length < 4096);
  const big = streams.filter((s) => s.data.length >= 4096);
  const miniFat = new Uint32Array(128).fill(FREE);
  const miniStreamParts: Uint8Array[] = [];
  const starts = new Map<string, number>();
  let miniCursor = 0;
  for (const s of mini) {
    const count = Math.max(1, Math.ceil(s.data.length / 64));
    starts.set(s.name, miniCursor);
    const padded = new Uint8Array(count * 64);
    padded.set(s.data);
    miniStreamParts.push(padded);
    for (let i = 0; i < count; i++) miniFat[miniCursor + i] = i === count - 1 ? ENDOFCHAIN : miniCursor + i + 1;
    miniCursor += count;
  }
  const miniStream = join(miniStreamParts);
  const rootStart = miniStream.length ? alloc(miniStream) : ENDOFCHAIN;
  for (const s of big) starts.set(s.name, alloc(s.data));

  const fatBytes = new Uint8Array(S);
  new Uint32Array(fatBytes.buffer).set(fat);
  sectors[0] = fatBytes;
  const mfBytes = new Uint8Array(S);
  new Uint32Array(mfBytes.buffer).set(miniFat);
  sectors[2] = mfBytes;

  const dir = new Uint8Array(S);
  const dv = new DataView(dir.buffer);
  const entry = (i: number, name: string, type: number, start: number, size: number) => {
    const o = i * 128;
    for (let k = 0; k < name.length; k++) dv.setUint16(o + k * 2, name.charCodeAt(k), true);
    dv.setUint16(o + 0x40, (name.length + 1) * 2, true);
    dir[o + 0x42] = type;
    dv.setUint32(o + 0x74, start, true);
    dv.setUint32(o + 0x78, size, true);
  };
  entry(0, 'Root Entry', 5, rootStart, miniStream.length);
  streams.forEach((s, i) => entry(i + 1, s.name, 2, starts.get(s.name)!, s.data.length));
  sectors[1] = dir;

  const header = new Uint8Array(S);
  const hv = new DataView(header.buffer);
  header.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  hv.setUint16(0x18, 0x3e, true);
  hv.setUint16(0x1a, 3, true);
  hv.setUint16(0x1c, 0xfffe, true);
  hv.setUint16(0x1e, 9, true);
  hv.setUint16(0x20, 6, true);
  hv.setUint32(0x2c, 1, true);
  hv.setUint32(0x30, 1, true);
  hv.setUint32(0x38, 4096, true);
  hv.setUint32(0x3c, 2, true);
  hv.setUint32(0x40, 1, true);
  hv.setUint32(0x44, ENDOFCHAIN, true);
  hv.setUint32(0x48, 0, true);
  for (let i = 0; i < 109; i++) hv.setUint32(0x4c + i * 4, i === 0 ? 0 : FREE, true);
  return join([header, ...sectors]);
}

function fakeDib(): Uint8Array {
  // 2x2, 24 bpp, no palette: 40-byte header + 2 rows of 8 bytes (6 pixel bytes + 2 padding)
  const dib = new Uint8Array(40 + 16);
  const v = new DataView(dib.buffer);
  v.setUint32(0, 40, true);
  v.setInt32(4, 2, true);
  v.setInt32(8, 2, true);
  v.setUint16(12, 1, true);
  v.setUint16(14, 24, true);
  v.setUint32(20, 16, true);
  return dib;
}

describe('extractSolidWorksPreview', () => {
  it('finds a PNG embedded in unrelated bytes (raw scan)', async () => {
    const image = fakePng(300);
    const file = join([noise(1000), new Uint8Array(SIG.slice(0, 5)), noise(50, 2), image, noise(500, 3)]);
    const result = extractSolidWorksPreview(file);
    expect(result?.type).toBe('image/png');
    expect(await bytesOf(result!.blob)).toEqual(image);
  });

  it('prefers the largest complete PNG in the raw scan', async () => {
    const small = fakePng(10);
    const large = fakePng(900);
    const result = extractSolidWorksPreview(join([noise(100), small, noise(100, 4), large, noise(100, 5)]));
    expect(await bytesOf(result!.blob)).toEqual(large);
  });

  it('reads a named, nibble-swapped, deflated section (2015+ layout)', async () => {
    const image = fakePng(2000);
    const packed = deflateSync(image);
    const name = Array.from('PreviewPNG', (c) => {
      const b = c.charCodeAt(0);
      return ((b >> 4) | (b << 4)) & 0xff;
    });
    const header = new Uint8Array(26 + name.length);
    header.set([0x14, 0x00, 0x06, 0x00, 0x08, 0x00]);
    const v = new DataView(header.buffer);
    v.setUint32(14, packed.length, true);
    v.setUint32(18, image.length, true);
    v.setUint32(22, name.length, true);
    header.set(name, 26);
    const file = join([noise(700), header, packed, noise(300, 9)]);
    const result = extractSolidWorksPreview(file);
    expect(result?.type).toBe('image/png');
    expect(await bytesOf(result!.blob)).toEqual(image);
  });

  it('reads PreviewPNG from a regular sector chain of a compound file', async () => {
    const image = fakePng(6000);
    expect(image.length).toBeGreaterThanOrEqual(4096);
    const file = buildCfb([{ name: 'Other', data: noise(100) }, { name: 'PreviewPNG', data: image }]);
    const result = extractSolidWorksPreview(file);
    expect(result?.type).toBe('image/png');
    expect(await bytesOf(result!.blob)).toEqual(image);
  });

  it('reads a small PreviewPNG from the mini stream', async () => {
    const image = fakePng(200);
    const file = buildCfb([{ name: 'Filler', data: noise(130, 7) }, { name: 'PreviewPNG', data: image }]);
    const result = extractSolidWorksPreview(file);
    expect(result?.type).toBe('image/png');
    expect(await bytesOf(result!.blob)).toEqual(image);
  });

  it('turns a Preview DIB stream into a BMP', async () => {
    const dib = fakeDib();
    const result = extractSolidWorksPreview(buildCfb([{ name: 'Preview', data: dib }]));
    expect(result?.type).toBe('image/bmp');
    const bmp = await bytesOf(result!.blob);
    expect(String.fromCharCode(bmp[0], bmp[1])).toBe('BM');
    expect(bmp.length).toBe(14 + dib.length);
    expect(bmp.subarray(14)).toEqual(dib);
  });

  it('survives a loop in the sector chain', () => {
    const image = fakePng(6000);
    const file = buildCfb([{ name: 'PreviewPNG', data: image }]);
    // sector 4 (first big sector) points to itself
    new DataView(file.buffer).setUint32(512 + 4 * 4, 4, true);
    expect(() => extractSolidWorksPreview(file)).not.toThrow();
  });

  it('returns null for empty, tiny and random input', () => {
    expect(extractSolidWorksPreview(new Uint8Array(0))).toBeNull();
    expect(extractSolidWorksPreview(new Uint8Array(5))).toBeNull();
    expect(extractSolidWorksPreview(noise(20000, 11))).toBeNull();
  });

  it('returns null (does not throw) for a truncated compound file', () => {
    const file = buildCfb([{ name: 'PreviewPNG', data: fakePng(6000) }]);
    expect(extractSolidWorksPreview(file.subarray(0, 700))).toBeNull();
  });
});

describe('dibToBmp', () => {
  it('writes a file header with the right size and pixel offset', () => {
    const dib = fakeDib();
    const bmp = dibToBmp(dib)!;
    const v = new DataView(bmp.buffer);
    expect(v.getUint32(2, true)).toBe(bmp.length);
    expect(v.getUint32(10, true)).toBe(14 + 40);
  });

  it('adds the palette size for an 8-bit image', () => {
    const dib = new Uint8Array(40 + 256 * 4 + 4);
    const v = new DataView(dib.buffer);
    v.setUint32(0, 40, true);
    v.setUint16(14, 8, true);
    expect(new DataView(dibToBmp(dib)!.buffer).getUint32(10, true)).toBe(14 + 40 + 1024);
  });

  it('rejects data that is not a DIB', () => {
    expect(dibToBmp(new Uint8Array(10))).toBeNull();
    expect(dibToBmp(noise(100))).toBeNull();
  });
});
