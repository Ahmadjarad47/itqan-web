import { inflateSync } from 'three/examples/jsm/libs/fflate.module.js';

export interface SolidWorksPreview {
  blob: Blob;
  type: 'image/png' | 'image/bmp';
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const CFB_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const SECTION_MARKER = [0x14, 0x00, 0x06, 0x00, 0x08, 0x00];

const ENDOFCHAIN = 0xfffffffe;
const MAX_SECTORS = 1 << 22;
const MAX_UNCOMPRESSED = 64 * 1024 * 1024;
const MAX_INFLATE_TOTAL = 256 * 1024 * 1024;
const MAX_SECTIONS_TRIED = 400;

/**
 * Pulls the thumbnail stored inside a SolidWorks file (.sldprt / .sldasm / .slddrw).
 * Never throws: returns null when nothing usable is found.
 */
export function extractSolidWorksPreview(bytes: Uint8Array): SolidWorksPreview | null {
  try {
    if (!bytes || bytes.length < 16) return null;
    return (
      attempt(() => fromCompoundFile(bytes)) ??
      attempt(() => fromCompressedSections(bytes)) ??
      attempt(() => fromRawScan(bytes))
    );
  } catch {
    return null;
  }
}

function attempt<T>(fn: () => T | null): T | null {
  try {
    return fn();
  } catch {
    return null;
  }
}

function png(data: Uint8Array): SolidWorksPreview {
  return { blob: new Blob([data as BlobPart], { type: 'image/png' }), type: 'image/png' };
}

function startsWith(data: Uint8Array, sig: number[], at = 0): boolean {
  if (at < 0 || at + sig.length > data.length) return false;
  for (let i = 0; i < sig.length; i++) if (data[at + i] !== sig[i]) return false;
  return true;
}

function indexOfSeq(data: Uint8Array, sig: number[], from: number): number {
  const first = sig[0];
  const last = data.length - sig.length;
  for (let i = from; i <= last; i++) {
    if (data[i] === first && startsWith(data, sig, i)) return i;
  }
  return -1;
}

// ───────────────────────── 1. OLE compound file (pre-2015) ─────────────────────────

/** Wraps a DIB (header + pixels, no file header) into a BMP file. */
export function dibToBmp(dib: Uint8Array): Uint8Array | null {
  if (dib.length < 40) return null;
  const view = new DataView(dib.buffer, dib.byteOffset, dib.byteLength);
  const headerSize = view.getUint32(0, true);
  if (headerSize < 12 || headerSize > 256 || headerSize > dib.length) return null;
  let bitCount: number;
  let colorsUsed = 0;
  let compression = 0;
  if (headerSize === 12) {
    bitCount = view.getUint16(10, true);
  } else {
    bitCount = view.getUint16(14, true);
    compression = view.getUint32(16, true);
    colorsUsed = view.getUint32(32, true);
  }
  if (![1, 4, 8, 16, 24, 32].includes(bitCount)) return null;
  const entrySize = headerSize === 12 ? 3 : 4;
  let paletteCount = 0;
  if (bitCount <= 8) paletteCount = colorsUsed || 1 << bitCount;
  let paletteSize = paletteCount * entrySize;
  // BI_BITFIELDS with a plain 40-byte header carries 3 masks after the header.
  if (headerSize === 40 && compression === 3) paletteSize += 12;
  const offset = 14 + headerSize + paletteSize;
  if (offset > 14 + dib.length) return null;
  const out = new Uint8Array(14 + dib.length);
  const ov = new DataView(out.buffer);
  out[0] = 0x42;
  out[1] = 0x4d;
  ov.setUint32(2, out.length, true);
  ov.setUint32(10, offset, true);
  out.set(dib, 14);
  return out;
}

interface DirEntry {
  name: string;
  type: number;
  start: number;
  size: number;
}

function fromCompoundFile(data: Uint8Array): SolidWorksPreview | null {
  if (!startsWith(data, CFB_MAGIC)) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data.length < 512) return null;

  const sectorShift = view.getUint16(0x1e, true);
  const miniShift = view.getUint16(0x20, true);
  if (sectorShift < 7 || sectorShift > 16 || miniShift > sectorShift) return null;
  const sectorSize = 1 << sectorShift;
  const miniSize = 1 << miniShift;
  const fatCount = view.getUint32(0x2c, true);
  const dirStart = view.getUint32(0x30, true);
  const cutoff = view.getUint32(0x38, true);
  const miniFatStart = view.getUint32(0x3c, true);
  const miniFatCount = view.getUint32(0x40, true);
  const difatStart = view.getUint32(0x44, true);
  const difatCount = view.getUint32(0x48, true);

  const sectorOffset = (n: number) => (n + 1) * sectorSize;
  const validSector = (n: number) => n >= 0 && n < MAX_SECTORS && sectorOffset(n) + 1 <= data.length;
  const readSector = (n: number): Uint8Array =>
    data.subarray(sectorOffset(n), Math.min(data.length, sectorOffset(n) + sectorSize));

  // DIFAT: 109 entries in the header, then a chain of DIFAT sectors.
  const fatSectors: number[] = [];
  for (let i = 0; i < 109 && fatSectors.length < fatCount; i++) {
    const s = view.getUint32(0x4c + i * 4, true);
    if (validSector(s)) fatSectors.push(s);
  }
  let difat = difatStart;
  const seenDifat = new Set<number>();
  for (let i = 0; i < difatCount && validSector(difat) && !seenDifat.has(difat) && fatSectors.length < fatCount; i++) {
    seenDifat.add(difat);
    const sec = readSector(difat);
    const sv = new DataView(sec.buffer, sec.byteOffset, sec.byteLength);
    const perSector = sectorSize / 4 - 1;
    for (let j = 0; j < perSector && (j + 1) * 4 <= sec.length && fatSectors.length < fatCount; j++) {
      const s = sv.getUint32(j * 4, true);
      if (validSector(s)) fatSectors.push(s);
    }
    difat = sec.length >= sectorSize ? sv.getUint32(sectorSize - 4, true) : ENDOFCHAIN;
  }
  if (fatSectors.length === 0) return null;

  const fat: number[] = [];
  for (const s of fatSectors) {
    const sec = readSector(s);
    const sv = new DataView(sec.buffer, sec.byteOffset, sec.byteLength);
    for (let j = 0; (j + 1) * 4 <= sec.length; j++) fat.push(sv.getUint32(j * 4, true));
  }

  const chain = (start: number, table: number[], valid: (n: number) => boolean): number[] => {
    const out: number[] = [];
    const seen = new Set<number>();
    let cur = start;
    while (valid(cur) && cur < table.length && !seen.has(cur) && out.length < MAX_SECTORS) {
      seen.add(cur);
      out.push(cur);
      cur = table[cur];
    }
    return out;
  };
  const readChain = (start: number): Uint8Array => {
    const parts = chain(start, fat, validSector).map(readSector);
    return concat(parts);
  };

  // Directory.
  const dirBytes = readChain(dirStart);
  const dv = new DataView(dirBytes.buffer, dirBytes.byteOffset, dirBytes.byteLength);
  const entries: DirEntry[] = [];
  for (let off = 0; off + 128 <= dirBytes.length; off += 128) {
    const type = dirBytes[off + 0x42];
    const nameLen = Math.min(dv.getUint16(off + 0x40, true), 64);
    let name = '';
    for (let i = 0; i + 1 < nameLen; i += 2) {
      const c = dv.getUint16(off + i, true);
      if (c === 0) break;
      name += String.fromCharCode(c);
    }
    entries.push({ name, type, start: dv.getUint32(off + 0x74, true), size: dv.getUint32(off + 0x78, true) });
  }
  const root = entries.find((e) => e.type === 5);

  let miniStream: Uint8Array | null = null;
  let miniFat: number[] | null = null;
  const loadMini = (): boolean => {
    if (miniStream && miniFat) return true;
    if (!root || miniFatCount === 0) return false;
    const stream = readChain(root.start).subarray(0, root.size);
    const mf = readChain(miniFatStart);
    const mv = new DataView(mf.buffer, mf.byteOffset, mf.byteLength);
    const table: number[] = [];
    for (let j = 0; (j + 1) * 4 <= mf.length; j++) table.push(mv.getUint32(j * 4, true));
    miniStream = stream;
    miniFat = table;
    return true;
  };

  const readStream = (e: DirEntry): Uint8Array | null => {
    if (e.size === 0 || e.size > MAX_UNCOMPRESSED) return null;
    if (e.size < cutoff) {
      if (!loadMini()) return null;
      const ms = miniStream!;
      const valid = (n: number) => n >= 0 && n * miniSize < ms.length;
      const parts = chain(e.start, miniFat!, valid).map((n) => ms.subarray(n * miniSize, Math.min(ms.length, (n + 1) * miniSize)));
      const all = concat(parts);
      return all.length >= e.size ? all.subarray(0, e.size) : null;
    }
    const all = readChain(e.start);
    return all.length >= e.size ? all.subarray(0, e.size) : null;
  };

  const streams = entries.filter((e) => e.type === 2);
  const pngEntry = streams.find((e) => e.name === 'PreviewPNG');
  if (pngEntry) {
    const bytes = readStream(pngEntry);
    if (bytes && startsWith(bytes, PNG_SIGNATURE)) return png(bytes.slice());
  }
  const dibEntry = streams.find((e) => e.name === 'Preview');
  if (dibEntry) {
    const bytes = readStream(dibEntry);
    if (bytes) {
      if (startsWith(bytes, PNG_SIGNATURE)) return png(bytes.slice());
      const bmp = dibToBmp(bytes);
      if (bmp) return { blob: new Blob([bmp as BlobPart], { type: 'image/bmp' }), type: 'image/bmp' };
    }
  }
  return null;
}

function concat(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

// ───────────────────────── 2. Compressed sections (2015+) ─────────────────────────

interface Section {
  name: string;
  dataStart: number;
  compressedSize: number;
}

function readSections(data: Uint8Array): Section[] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const sections: Section[] = [];
  let from = 0;
  while (sections.length < MAX_SECTIONS_TRIED * 4) {
    const p = indexOfSeq(data, SECTION_MARKER, from);
    if (p < 0) break;
    from = p + 1;
    if (p + 26 > data.length) continue;
    const compressedSize = view.getUint32(p + 14, true);
    const uncompressedSize = view.getUint32(p + 18, true);
    const nameLength = view.getUint32(p + 22, true);
    if (nameLength < 1 || nameLength > 512) continue;
    if (uncompressedSize > MAX_UNCOMPRESSED) continue;
    const dataStart = p + 26 + nameLength;
    if (compressedSize === 0 || dataStart + compressedSize > data.length) continue;
    const raw = data.subarray(p + 26, p + 26 + nameLength);
    const swapped = Array.from(raw, (b) => ((b >> 4) | (b << 4)) & 0xff);
    const printable = (arr: number[]) => arr.every((b) => b >= 0x20 && b < 0x7f);
    const chosen = printable(swapped) ? swapped : printable(Array.from(raw)) ? Array.from(raw) : swapped;
    sections.push({ name: String.fromCharCode(...chosen.map((b) => (b >= 0x20 && b < 0x7f ? b : 0x3f))), dataStart, compressedSize });
  }
  return sections;
}

function fromCompressedSections(data: Uint8Array): SolidWorksPreview | null {
  const sections = readSections(data);
  if (sections.length === 0) return null;
  let budget = MAX_INFLATE_TOTAL;
  const tryInflate = (s: Section): Uint8Array | null => {
    if (s.compressedSize > budget) return null;
    budget -= s.compressedSize;
    try {
      const out = inflateSync(data.subarray(s.dataStart, s.dataStart + s.compressedSize));
      return startsWith(out, PNG_SIGNATURE) ? out : null;
    } catch {
      return null;
    }
  };

  for (const s of sections) {
    if (/preview/i.test(s.name)) {
      const out = tryInflate(s);
      if (out) return png(out);
    }
  }
  let best: Uint8Array | null = null;
  for (const s of sections.slice(0, MAX_SECTIONS_TRIED)) {
    const out = tryInflate(s);
    if (out && (!best || out.length > best.length)) best = out;
  }
  return best ? png(best) : null;
}

// ───────────────────────── 3. Raw PNG scan ─────────────────────────

function fromRawScan(data: Uint8Array): SolidWorksPreview | null {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let best: Uint8Array | null = null;
  let from = 0;
  while (true) {
    const start = indexOfSeq(data, PNG_SIGNATURE, from);
    if (start < 0) break;
    from = start + 1;
    let pos = start + 8;
    let end = -1;
    let first = true;
    while (pos + 12 <= data.length) {
      const length = view.getUint32(pos, false);
      const type = String.fromCharCode(data[pos + 4], data[pos + 5], data[pos + 6], data[pos + 7]);
      if (!/^[A-Za-z]{4}$/.test(type) || (first && type !== 'IHDR')) break;
      first = false;
      const next = pos + 12 + length;
      if (length > 0x7fffffff || next > data.length) break;
      if (type === 'IEND') {
        end = next;
        break;
      }
      pos = next;
    }
    if (end > 0 && (!best || end - start > best.length)) best = data.slice(start, end);
  }
  return best ? png(best) : null;
}
