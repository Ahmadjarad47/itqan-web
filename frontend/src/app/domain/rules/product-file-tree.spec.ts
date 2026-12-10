import { BomNode, Folder, FolderTree } from '../models';
import { BomTree } from './bom-tree';
import { componentNode, fileNodeKey, folderNode, ProductFileTree } from './product-file-tree';

const node = (id: string, parentId: string | null, code: string, name: string) => ({ id, parentId, code, name }) as unknown as BomNode;
const folder = (id: string, parentId: string | null, name: string): Folder => ({ id, parentId, name, folderCount: 0, fileCount: 0, version: 1 });

const bom = new BomTree([node('r', null, 'ATL-200', 'خط تعبئة'), node('a', 'r', 'ATL-4', 'النظام الهوائي'), node('b', 'a', 'ATL-4.2', 'وحدة FRL'), node('c', 'r', 'ATL-5', 'الكهرباء')]);
const folders = new Map([
  ['a', new FolderTree([folder('f1', null, 'رسومات'), folder('f2', 'f1', 'مراجعات')])],
  ['b', new FolderTree([])],
]);
const tree = new ProductFileTree(bom, folders);

describe('ProductFileTree', () => {
  it('lists sub-components in product order, then the component\'s own folders', () => {
    expect(tree.children(componentNode('r')).map(fileNodeKey)).toEqual(['c:a', 'c:c']);
    expect(tree.children(componentNode('a')).map(fileNodeKey)).toEqual(['c:b', 'f:f1']);
    expect(tree.children(folderNode('a', 'f1')).map(fileNodeKey)).toEqual(['f:f2']);
  });

  it('labels components with code and name and folders with their name', () => {
    expect(tree.label(componentNode('b'))).toBe('ATL-4.2 · وحدة FRL');
    expect(tree.label(folderNode('a', 'f1'))).toBe('رسومات');
  });

  it('can open a component whose folders are not read yet, until they are known to be none', () => {
    expect(tree.hasChildren(componentNode('c'))).toBe(true); // unknown
    expect(tree.hasChildren(componentNode('b'))).toBe(false); // read, empty, no sub-components
  });

  it('gives the path from the product root, components first, then folders', () => {
    expect(tree.ancestry(folderNode('a', 'f2')).map(fileNodeKey)).toEqual(['c:r', 'c:a', 'f:f1', 'f:f2']);
    expect(tree.ancestry(componentNode('b')).map(fileNodeKey)).toEqual(['c:r', 'c:a', 'c:b']);
  });

  it('searches component names, codes and loaded folder names, keeping the ancestors', () => {
    expect([...tree.matching('frl', 'r')].sort()).toEqual(['c:a', 'c:b', 'c:r']);
    expect([...tree.matching('ATL-5', 'r')].sort()).toEqual(['c:c', 'c:r']);
    expect([...tree.matching('مراجعات', 'r')].sort()).toEqual(['c:a', 'c:r', 'f:f1', 'f:f2']);
    expect(tree.matching('  ', 'r').size).toBe(0);
  });
});
