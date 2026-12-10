import { TestBed } from '@angular/core/testing';
import { ATTACHMENT_RULES, FileTypeRule } from '@domain/models';
import { FileTypeGateway } from '@domain/ports/file-type.gateway';
import { FileTypeStore } from './file-type.store';

const rule = (kind: FileTypeRule['kind'], extensions: string[], version = 1): FileTypeRule => ({ kind, label: kind, extensions, version });

describe('FileTypeStore', () => {
  let store: FileTypeStore;
  let reads: number;
  let fail: boolean;
  let saved: { kind: string; extensions: readonly string[]; version: number }[];

  beforeEach(() => {
    reads = 0;
    fail = false;
    saved = [];
    TestBed.configureTestingModule({
      providers: [
        {
          provide: FileTypeGateway,
          useValue: {
            list: async () => {
              reads++;
              if (fail) throw new Error('down');
              return [rule('model3d', ['step', 'sldasm'], 4), rule('document', ['pdf'])];
            },
            save: async (kind: FileTypeRule['kind'], extensions: string[], version: number) => {
              saved.push({ kind, extensions, version });
              return rule(kind, extensions, version + 1);
            },
          },
        },
      ],
    });
    store = TestBed.inject(FileTypeStore);
  });

  it('falls back to the built-in lists until loaded', () => {
    expect(store.extensionsFor('model3d')).toEqual(ATTACHMENT_RULES.model3d.extensions);
  });

  it('keeps the built-in lists when loading fails', async () => {
    fail = true;
    await store.load();
    expect(store.extensionsFor('document')).toEqual(ATTACHMENT_RULES.document.extensions);
  });

  it('loads once, even when asked twice at the same moment', async () => {
    await Promise.all([store.load(), store.load()]);
    await store.load();
    expect(reads).toBe(1);
    expect(store.extensionsFor('model3d')).toEqual(['step', 'sldasm']);
  });

  it('saves with the stored version and replaces the cached item', async () => {
    await store.load();
    await store.save('model3d', ['step', 'sldasm', 'sldprt']);
    expect(saved).toEqual([{ kind: 'model3d', extensions: ['step', 'sldasm', 'sldprt'], version: 4 }]);
    expect(store.extensionsFor('model3d')).toEqual(['step', 'sldasm', 'sldprt']);
    expect(store.find('model3d')?.version).toBe(5);
  });
});
