/** The fflate build bundled with three (loaded on demand so it stays out of the main bundle). */
export type Fflate = typeof import('three/examples/jsm/libs/fflate.module.js');

export interface ZipEntry {
  /** Full path inside the archive, e.g. `docs/b.pdf`. */
  readonly name: string;
  /** Uncompressed size in bytes. */
  readonly size: number;
}

/** Entries larger than this are offered for download only. */
export const MAX_INLINE_BYTES = 300 * 1024 * 1024;

export function loadFflate(): Promise<Fflate> {
  return import('three/examples/jsm/libs/fflate.module.js');
}

/** Lists the files of a zip (directories skipped) without decompressing any of them. Throws on a corrupt archive. */
export function listZipEntries(fflate: Fflate, bytes: Uint8Array): ZipEntry[] {
  const entries: ZipEntry[] = [];
  fflate.unzipSync(bytes, {
    filter: (file) => {
      if (!file.name.endsWith('/')) entries.push({ name: file.name, size: file.originalSize });
      return false;
    },
  });
  return entries.sort(compareEntries);
}

/** Decompresses just one entry; null when the archive has no such file. */
export function readZipEntry(fflate: Fflate, bytes: Uint8Array, name: string): Uint8Array | null {
  const files = fflate.unzipSync(bytes, { filter: (file) => file.name === name });
  return files[name] ?? null;
}

/** The folder part of an entry path ('' for a top-level file). */
export function entryFolder(name: string): string {
  const i = name.lastIndexOf('/');
  return i < 0 ? '' : name.slice(0, i);
}

/** The file part of an entry path. */
export function entryBaseName(name: string): string {
  return name.slice(name.lastIndexOf('/') + 1);
}

/** Readable size: بايت / ك.ب / م.ب. */
export function formatBytes(size: number): string {
  if (size < 1024) return `${size} بايت`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} ك.ب`;
  return `${(size / (1024 * 1024)).toFixed(1)} م.ب`;
}

/** The number of files with the Arabic counted noun: ملف واحد، ملفان، 3 ملفات، 11 ملفاً. */
export function fileCountLabel(count: number): string {
  if (count === 1) return 'ملف واحد';
  if (count === 2) return 'ملفان';
  const lastTwo = count % 100;
  if (lastTwo >= 3 && lastTwo <= 10) return `${count} ملفات`;
  if (lastTwo >= 11) return `${count} ملفاً`;
  return `${count} ملف`;
}

/** Folders first (top-level files before nested ones), then naturally by path. */
function compareEntries(a: ZipEntry, b: ZipEntry): number {
  const fa = entryFolder(a.name);
  const fb = entryFolder(b.name);
  if ((fa === '') !== (fb === '')) return fa === '' ? 1 : -1;
  return a.name.localeCompare(b.name, undefined, { numeric: true });
}
