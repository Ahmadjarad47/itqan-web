import { Attachment, AttachmentKind, OfficeSession } from '../models/attachment';
import { EntityId } from '../models/common';
import { PurchaseStageKey } from '../models/purchase';

export type AttachmentOwnerType = 'bom-node' | 'material' | 'purchase' | 'stock-movement' | 'task';

/** The record a file hangs on. A purchase request's files belong to one of its stages. */
export interface AttachmentOwner {
  readonly type: AttachmentOwnerType;
  readonly id: EntityId;
  readonly subKey?: PurchaseStageKey;
  /** Narrows a purchase stage to one contact, quote or award. */
  readonly subId?: EntityId;
}

/** Port to the file store: the bytes live in object storage, the server keeps the metadata. */
export abstract class AttachmentGateway {
  abstract list(owner: AttachmentOwner): Promise<Attachment[]>;
  /** The files of one folder of a component; null = its top level. */
  abstract listFolder(owner: AttachmentOwner, folderId: EntityId | null): Promise<Attachment[]>;
  abstract get(id: EntityId): Promise<Attachment>;
  /** `kind` may be left out for a component file: the server picks it from the stored lists. */
  abstract upload(owner: AttachmentOwner, file: File, kind?: AttachmentKind | null, folderId?: EntityId | null): Promise<Attachment>;
  abstract move(attachment: Attachment, folderId: EntityId | null): Promise<Attachment>;
  abstract remove(attachment: Attachment): Promise<void>;
  abstract download(id: EntityId): Promise<Blob>;
  /** The DXF copy of a DWG. */
  abstract preview(id: EntityId): Promise<Blob>;
  /** The editor config for an Office file; null when the editor is off or the file is not an Office document (404). */
  abstract officeSession(id: EntityId): Promise<OfficeSession | null>;
}
