import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BomStore } from '@application/state/bom.store';
import { Attachment, BomNode, Folder } from '@domain/models';
import { AttachmentGateway } from '@domain/ports/attachment.gateway';
import { FileTypeGateway } from '@domain/ports/file-type.gateway';
import { FolderGateway } from '@domain/ports/folder.gateway';
import { BomTree } from '@domain/rules';
import { FolderBrowser } from './folder-browser';

const folders: Folder[] = [
  { id: 'a', parentId: null, name: 'رسومات', folderCount: 1, fileCount: 1, version: 1 },
  { id: 'b', parentId: 'a', name: 'مراجعات', folderCount: 0, fileCount: 0, version: 1 },
];
const file: Attachment = { id: 'f1', name: 'plan.pdf', size: 2048, kind: 'drawing2d', uploadedAt: '2026-12-01T08:00:00Z', version: 1, folderId: 'a', uploadedByName: 'سامر' };

const node = (id: string, parentId: string | null, code: string, name: string) => ({ id, parentId, code, name, projectId: 'p' }) as unknown as BomNode;
const bomTree = new BomTree([node('r', null, 'ATL-200', 'خط تعبئة'), node('n', 'r', 'ATL-4', 'النظام الهوائي'), node('s1', 'n', 'ATL-4.1', 'وحدة FRL'), node('s2', 'n', 'ATL-4.2', 'منظّم'), node('leaf', 'n', 'ATL-4.3', 'ورقة')]);

async function render(canEdit: boolean, folder: string | null, nodeId = 'leaf', at: string | null = null) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: BomStore, useValue: { tree: () => bomTree } },
      { provide: FileTypeGateway, useValue: { list: async () => [] } },
      { provide: FolderGateway, useValue: { list: async () => folders, summary: async (ids: string[]) => ids.map((ownerId) => ({ ownerId, folderCount: 0, fileCount: ownerId === 's1' ? 4 : 0 })) } },
      { provide: AttachmentGateway, useValue: { listFolder: async (_o: unknown, id: string | null) => (id === 'a' ? [file] : []) } },
    ],
  });
  const fixture = TestBed.createComponent(FolderBrowser);
  fixture.componentRef.setInput('projectId', 'p');
  fixture.componentRef.setInput('nodeId', nodeId);
  fixture.componentRef.setInput('at', at);
  fixture.componentRef.setInput('canEdit', canEdit);
  fixture.componentRef.setInput('folder', folder);
  await fixture.whenStable();
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('FolderBrowser', () => {
  it('shows the top level as folder cards with their counts', async () => {
    const el = await render(true, null);
    expect(el.querySelector('.card-folder')?.textContent).toContain('رسومات');
    expect(el.querySelector('.card-folder small')?.textContent).toContain('1 مجلد · 1 ملف');
    expect(el.textContent).toContain('فولدر جديد هنا');
  });

  it('lists the files of the open folder with a link to the viewer', async () => {
    const el = await render(true, 'a');
    expect(el.querySelector('.file__name')?.getAttribute('href')).toContain('/projects/p/items/leaf/files/f1');
    expect(el.querySelector('.crumb--current')?.textContent).toContain('رسومات');
  });

  it('shows the product tree: sub-components first, with their counts, then the folders', async () => {
    const el = await render(true, null, 'n');
    const cards = Array.from(el.querySelectorAll('.card-folder')).map((c) => c.textContent ?? '');
    expect(cards[0]).toContain('ATL-4.1 · وحدة FRL');
    expect(cards[0]).toContain('0 مكوّن فرعي · 4 ملف');
    expect(cards[1]).toContain('ATL-4.2');
    expect(cards.some((c) => c.includes('رسومات'))).toBe(true);
    expect(el.querySelector('app-file-tree')?.textContent).toContain('ATL-200 · خط تعبئة'); // rooted at the product
    expect(el.querySelector('.crumb--current')?.textContent).toContain('ATL-4');
  });

  it('opens another component of the product through `at`', async () => {
    const el = await render(true, null, 'leaf', 'n');
    expect(el.querySelector('.pane__title')?.textContent).toContain('ATL-4 · النظام الهوائي');
    expect(el.querySelector('.file__name')).toBeNull();
  });

  it('links a file with the owner and the folder so the viewer returns there', async () => {
    const el = await render(true, 'a', 'leaf', 'n');
    expect(el.querySelector('.file__name')?.getAttribute('href')).toBe('/projects/p/items/leaf/files/f1?at=n&folder=a');
  });

  it('is read-only without edit rights', async () => {
    const el = await render(false, 'a');
    expect(el.textContent).not.toContain('فولدر جديد');
    expect(el.querySelector('app-file-drop')).toBeNull();
    expect(el.querySelector('[draggable="true"]')).toBeNull();
  });
});
