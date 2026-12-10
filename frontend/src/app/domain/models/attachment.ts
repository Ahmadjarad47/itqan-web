import { EntityId, IsoDateTime } from './common';

export type AttachmentKind = 'drawing2d' | 'model3d' | 'quality' | 'document';

/** A file attached to a record: the bytes are in object storage, the server holds this metadata. */
export interface Attachment {
  readonly id: EntityId;
  readonly name: string;
  readonly size: number;
  readonly kind: AttachmentKind;
  readonly uploadedAt: IsoDateTime;
  /** The file the employee picked, until it has been uploaded. */
  readonly file?: File;
  /** Server version, sent as If-Match when the file is deleted. */
  readonly version?: number;
  /** The purchase stage a purchase request's file belongs to. */
  readonly stage?: string;
  /** The contact, quote or award of a purchase request the file belongs to (spec 11); absent for the stage itself. */
  readonly subId?: string;
  /** The component folder the file sits in; absent at the top level (and for other owners). */
  readonly folderId?: EntityId;
  /** Whether a DWG has its DXF copy yet. */
  readonly previewStatus?: PreviewStatus;
  readonly uploadedByName?: string;
}

export type PreviewStatus = 'none' | 'pending' | 'ready' | 'failed';

export interface AttachmentRule {
  readonly label: string;
  readonly extensions: readonly string[];
}

export const ATTACHMENT_RULES: Record<AttachmentKind, AttachmentRule> = {
  drawing2d: { label: 'رسم ثنائي الأبعاد', extensions: ['pdf', 'dxf', 'dwg'] },
  model3d: { label: 'نموذج ثلاثي الأبعاد', extensions: ['step', 'stp', 'iges', 'igs', 'sldprt'] },
  quality: { label: 'استمارة مراقبة الجودة', extensions: ['pdf', 'docx', 'xlsx'] },
  document: { label: 'مستند', extensions: ['pdf', 'docx', 'xlsx', 'png', 'jpg', 'zip'] },
};

export function fileExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
}

/** The allowed extensions of one attachment kind, as an administrator set them. */
export interface FileTypeRule {
  readonly kind: AttachmentKind;
  readonly label: string;
  readonly extensions: readonly string[];
  /** Server version, sent as If-Match when the list is saved. */
  readonly version: number;
}

export const EXTENSION_PATTERN = /^[a-z0-9]{1,15}$/;

/** An extension as the server stores it: trimmed, lower case, without a leading dot. */
export function normalizeExtension(raw: string): string {
  return raw.trim().toLowerCase().replace(/^\.+/, '');
}

/** What the browser needs to open the OnlyOffice editor: the document server and its signed editor config (passed on untouched). */
export interface OfficeSession {
  readonly documentServerUrl: string;
  readonly config: unknown;
}
