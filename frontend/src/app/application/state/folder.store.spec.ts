import { TestBed } from '@angular/core/testing';
import { ConfirmService } from '@core/feedback/confirm.service';
import { ToastService } from '@core/feedback/toast.service';
import { Attachment, Folder, folderNameError, FolderTree } from '@domain/models';
import { AttachmentGateway } from '@domain/ports/attachment.gateway';
import { FolderGateway } from '@domain/ports/folder.gateway';
import { FolderStore } from './folder.store';

const folder = (id: string, parentId: string | null, name: string, fileCount = 0): Folder => ({ id, parentId, name, folderCount: 0, fileCount, version: 1 });
const file = (id: string, folderId?: string): Attachment => ({ id, name: `${id}.pdf`, size: 1, kind: 'document', uploadedAt: '2026-12-01T08:00:00Z', version: 1, folderId });

describe('FolderTree', () => {
  const tree = new FolderTree([folder('a', null, 'ب'), folder('b', 'a', 'جـ', 2), folder('c', 'b', 'د', 3), folder('d', null, 'أ')]);

  it('sorts siblings and walks paths and descendants', () => {
    expect(tree.children(null).map((f) => f.id)).toEqual(['d', 'a']);
    expect(tree.path('c').map((f) => f.id)).toEqual(['a', 'b', 'c']);
    expect(tree.descendants('a').map((f) => f.id)).toEqual(['b', 'c']);
    expect([...tree.subtreeIds('b')]).toEqual(['b', 'c']);
    expect(tree.fileTotal('a')).toBe(5);
  });

  it('keeps the ancestors of a match', () => {
    expect([...tree.matching('د')].sort()).toEqual(['a', 'b', 'c']);
    expect(tree.matching('').size).toBe(0);
  });
});

describe('FolderStore', () => {
  let store: FolderStore;
  let folders: Folder[];
  let files: Record<string, Attachment[]>;
  let calls: string[];
  let answer: boolean;
  let failNext: string | null;

  beforeEach(() => {
    folders = [folder('a', null, 'رسومات'), folder('b', 'a', 'مراجعات')];
    files = { '': [file('top')], a: [file('f1', 'a')] };
    calls = [];
    answer = true;
    failNext = null;
    const guard = (name: string) => {
      calls.push(name);
      if (failNext === name) {
        failNext = null;
        throw new Error('refused');
      }
    };
    TestBed.configureTestingModule({
      providers: [
        FolderStore,
        { provide: ConfirmService, useValue: { ask: async (request: { message: string }) => { calls.push(`ask:${request.message}`); return answer; } } },
        {
          provide: FolderGateway,
          useValue: {
            list: async (owner: string) => {
              calls.push(`list:${owner}`);
              return owner === 'other' ? [folder('o1', null, 'آخر')] : [...folders];
            },
            summary: async (ids: string[]) => {
              calls.push(`summary:${ids.join(',')}`);
              return ids.filter((id) => id !== 'ghost').map((ownerId) => ({ ownerId, folderCount: 1, fileCount: 2 }));
            },
            create: async (_o: string, parentId: string | null, name: string) => {
              guard('create');
              const created = folder(`n-${name}`, parentId, name);
              folders.push(created);
              return created;
            },
            rename: async (f: Folder, name: string) => {
              guard('rename');
              folders = folders.map((x) => (x.id === f.id ? { ...x, name } : x));
              return f;
            },
            move: async (f: Folder, parentId: string | null) => {
              guard('move');
              folders = folders.map((x) => (x.id === f.id ? { ...x, parentId } : x));
              return f;
            },
            remove: async (f: Folder) => {
              guard('remove');
              folders = folders.filter((x) => x.id !== f.id && x.parentId !== f.id);
            },
          },
        },
        {
          provide: AttachmentGateway,
          useValue: {
            listFolder: async (_o: unknown, id: string | null) => [...(files[id ?? ''] ?? [])],
            upload: async (_o: unknown, upload: File, kind: unknown, folderId: string | null) => {
              guard('upload');
              calls.push(`upload:${upload.name}:${kind}:${folderId}`);
              const saved = file(upload.name, folderId ?? undefined);
              (files[folderId ?? ''] ??= []).push(saved);
              return saved;
            },
            move: async (f: Attachment, folderId: string | null) => {
              guard('moveFile');
              files[f.folderId ?? ''] = files[f.folderId ?? ''].filter((x) => x.id !== f.id);
              (files[folderId ?? ''] ??= []).push({ ...f, folderId: folderId ?? undefined });
              return f;
            },
            remove: async (f: Attachment) => {
              guard('removeFile');
              files[f.folderId ?? ''] = files[f.folderId ?? ''].filter((x) => x.id !== f.id);
            },
          },
        },
      ],
    });
    store = TestBed.inject(FolderStore);
  });

  it('caches the folders of every component the tree opens and reads them again on reload', async () => {
    await store.open('comp');
    await store.ensure('other');
    await store.ensure('other');
    expect(calls.filter((c) => c === 'list:other')).toHaveLength(1);
    expect(store.trees().get('other')?.children(null).map((f) => f.name)).toEqual(['آخر']);
    expect(store.folders().map((f) => f.id)).toEqual(['a', 'b']); // the open component is unchanged
    await store.reload();
    expect(calls.filter((c) => c === 'list:other')).toHaveLength(2);
  });

  it('keeps the cache when another component is opened, and acts on the open one', async () => {
    await store.open('comp');
    await store.ensure('other');
    await store.open('other');
    expect(store.folders().map((f) => f.id)).toEqual(['o1']);
    expect(store.trees().has('comp')).toBe(true);
  });

  it('reads the counts of the visible sub-components in one call, leaves out unknown ones and refreshes them on reload', async () => {
    await store.open('comp');
    await store.loadSummary(['x', 'y', 'ghost']);
    expect(calls.filter((c) => c.startsWith('summary:'))).toEqual(['summary:x,y,ghost']);
    expect(store.summary().get('x')).toEqual({ ownerId: 'x', folderCount: 1, fileCount: 2 });
    expect(store.summary().has('ghost')).toBe(false);
    await store.reload();
    expect(calls.filter((c) => c.startsWith('summary:'))).toHaveLength(2);
    await store.loadSummary([]);
    expect(store.summary().size).toBe(0);
  });

  it('opens a folder and lists its folders and files', async () => {
    await store.open('comp', 'a');
    expect(store.breadcrumb().map((f) => f.name)).toEqual(['رسومات']);
    expect(store.files().map((f) => f.id)).toEqual(['f1']);
    expect(store.subfolders().map((f) => f.id)).toEqual(['b']);
  });

  it('falls back to the top level for an unknown folder', async () => {
    await store.open('comp', 'gone');
    expect(store.currentId()).toBeNull();
    expect(store.files().map((f) => f.id)).toEqual(['top']);
  });

  it('creates a folder in the open one', async () => {
    await store.open('comp', 'a');
    await store.create(' جديد ');
    expect(store.subfolders().map((f) => f.name)).toContain('جديد');
  });

  it('reports a refused create and keeps the list', async () => {
    await store.open('comp');
    failNext = 'create';
    expect(await store.create('x')).toBeNull();
    expect(TestBed.inject(ToastService).toasts().some((t) => t.title === 'تعذّر إنشاء الفولدر')).toBe(true);
  });

  it('renames and moves a folder, and never into itself', async () => {
    await store.open('comp');
    await store.rename(store.tree().find('a')!, 'جديد');
    expect(store.tree().find('a')?.name).toBe('جديد');
    expect(await store.move(store.tree().find('a')!, 'b')).toBe(false);
    expect(calls).not.toContain('move');
    expect(await store.move(store.tree().find('b')!, null)).toBe(true);
    expect(store.tree().find('b')?.parentId).toBeNull();
  });

  it('confirms a delete with the counts, and leaves it when declined', async () => {
    folders = [folder('a', null, 'رسومات', 2), folder('b', 'a', 'مراجعات', 3)];
    await store.open('comp');
    answer = false;
    expect(await store.remove(store.tree().find('a')!)).toBe(false);
    expect(calls.find((c) => c.startsWith('ask:'))).toContain('1 فولدر فرعي و5 ملف');
    expect(calls).not.toContain('remove');
    answer = true;
    await store.remove(store.tree().find('a')!);
    expect(store.folders()).toEqual([]);
  });

  it('goes up to the parent when the open folder is deleted', async () => {
    await store.open('comp', 'b');
    await store.remove(store.tree().find('b')!);
    expect(store.currentId()).toBe('a');
  });

  it('uploads into the open folder without a kind and skips a refused file', async () => {
    await store.open('comp', 'a');
    failNext = 'upload';
    const count = await store.upload([new File(['x'], 'one.step'), new File(['x'], 'two.pdf')]);
    expect(count).toBe(1);
    expect(calls).toContain('upload:two.pdf:null:a');
    expect(store.files().map((f) => f.id)).toContain('two.pdf');
  });

  it('moves and deletes a file', async () => {
    await store.open('comp', 'a');
    await store.moveFile(store.files()[0], null);
    expect(store.files()).toEqual([]);
    await store.select(null);
    expect(store.files().map((f) => f.id)).toContain('f1');
    await store.removeFile(store.files()[0]);
    expect(calls).toContain('removeFile');
  });

  it('ignores a slow read overtaken by a newer one', async () => {
    await store.open('comp');
    const first = store.select('a');
    const second = store.select(null);
    await Promise.all([first, second]);
    expect(store.currentId()).toBeNull();
    expect(store.files().map((f) => f.id)).toEqual(['top']);
  });
});

describe('folderNameError', () => {
  it('follows rule D1', () => {
    expect(folderNameError(' رسومات ')).toBeNull();
    expect(folderNameError('   ')).not.toBeNull();
    expect(folderNameError('a/b')).not.toBeNull();
    expect(folderNameError('x'.repeat(121))).not.toBeNull();
    expect(folderNameError('x'.repeat(120))).toBeNull();
  });
});
