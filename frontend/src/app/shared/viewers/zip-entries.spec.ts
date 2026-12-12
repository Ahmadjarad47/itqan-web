import { describe, expect, it } from 'vitest';
import { entryBaseName, entryFolder, fileCountLabel, formatBytes, listZipEntries, loadFflate, readZipEntry } from './zip-entries';

const enc = (s: string) => new TextEncoder().encode(s);

async function sample() {
  const fflate = await loadFflate();
  const bytes = fflate.zipSync({ 'docs/': new Uint8Array(0), 'a.txt': enc('hello'), 'docs/b.pdf': enc('%PDF-1.4 body') });
  return { fflate, bytes };
}

describe('zip-entries', () => {
  it('lists files with their sizes and skips directories', async () => {
    const { fflate, bytes } = await sample();
    const entries = listZipEntries(fflate, bytes);
    expect(entries.map((e) => e.name).sort()).toEqual(['a.txt', 'docs/b.pdf']);
    expect(entries.find((e) => e.name === 'a.txt')?.size).toBe(5);
    expect(entries.find((e) => e.name === 'docs/b.pdf')?.size).toBe(13);
  });

  it('puts folders first', async () => {
    const { fflate, bytes } = await sample();
    expect(listZipEntries(fflate, bytes).map((e) => e.name)).toEqual(['docs/b.pdf', 'a.txt']);
  });

  it('reads one entry and returns null for a missing name', async () => {
    const { fflate, bytes } = await sample();
    expect(new TextDecoder().decode(readZipEntry(fflate, bytes, 'a.txt')!)).toBe('hello');
    expect(readZipEntry(fflate, bytes, 'nope.txt')).toBeNull();
  });

  it('throws on bytes that are not a zip', async () => {
    const fflate = await loadFflate();
    expect(() => listZipEntries(fflate, enc('this is definitely not a zip archive'))).toThrow();
  });

  it('counts files with the right Arabic noun', () => {
    expect([1, 2, 4, 10, 11, 25, 100, 103].map(fileCountLabel)).toEqual(['ملف واحد', 'ملفان', '4 ملفات', '10 ملفات', '11 ملفاً', '25 ملفاً', '100 ملف', '103 ملفات']);
  });

  it('splits paths and formats sizes', () => {
    expect(entryFolder('docs/x/b.pdf')).toBe('docs/x');
    expect(entryFolder('a.txt')).toBe('');
    expect(entryBaseName('docs/x/b.pdf')).toBe('b.pdf');
    expect(formatBytes(10)).toBe('10 بايت');
    expect(formatBytes(2048)).toBe('2.0 ك.ب');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 م.ب');
  });
});
