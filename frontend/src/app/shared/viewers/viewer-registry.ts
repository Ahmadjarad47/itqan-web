import { fileExtension } from '@domain/models';

export type ViewerKind =
  | 'pdf'
  | 'image'
  | 'text'
  | 'dxf'
  | 'dwg'
  | 'model3d'
  | 'office'
  | 'archive'
  | 'drawio'
  | 'solidworks'
  | 'none';

const KINDS: Readonly<Record<string, ViewerKind>> = {
  pdf: 'pdf',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  webp: 'image',
  gif: 'image',
  txt: 'text',
  csv: 'text',
  dxf: 'dxf',
  dwg: 'dwg',
  step: 'model3d',
  stp: 'model3d',
  iges: 'model3d',
  igs: 'model3d',
  stl: 'model3d',
  '3mf': 'model3d',
  docx: 'office',
  xlsx: 'office',
  pptx: 'office',
  odt: 'office',
  ods: 'office',
  odp: 'office',
  zip: 'archive',
  drawio: 'drawio',
  draw: 'drawio',
  dio: 'drawio',
  sldprt: 'solidworks',
  sldasm: 'solidworks',
  slddrw: 'solidworks',
};

/** Which viewer shows a file, chosen by its extension (spec 18, rule V3). */
export function viewerFor(fileName: string): ViewerKind {
  return KINDS[fileExtension(fileName)] ?? 'none';
}
