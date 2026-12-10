import { describe, expect, it } from 'vitest';
import { viewerFor } from './viewer-registry';

describe('viewerFor', () => {
  it.each([
    ['a.pdf', 'pdf'],
    ['a.PNG', 'image'],
    ['a.jpg', 'image'],
    ['a.jpeg', 'image'],
    ['a.webp', 'image'],
    ['a.gif', 'image'],
    ['a.txt', 'text'],
    ['a.csv', 'text'],
    ['a.dxf', 'dxf'],
    ['a.dwg', 'dwg'],
    ['a.step', 'model3d'],
    ['a.STP', 'model3d'],
    ['a.iges', 'model3d'],
    ['a.igs', 'model3d'],
    ['a.docx', 'office'],
    ['a.xlsx', 'office'],
    ['a.pptx', 'office'],
    ['a.odt', 'office'],
    ['a.ods', 'office'],
    ['a.odp', 'office'],
    ['a.sldprt', 'none'],
    ['a.zip', 'none'],
    ['noextension', 'none'],
    ['archive.tar.pdf', 'pdf'],
  ])('%s -> %s', (name, kind) => {
    expect(viewerFor(name)).toBe(kind);
  });
});
