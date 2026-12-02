import { Attachment, AttachmentKind } from '../models/attachment';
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
  abstract upload(owner: AttachmentOwner, file: File, kind: AttachmentKind): Promise<Attachment>;
  abstract remove(attachment: Attachment): Promise<void>;
  abstract download(id: EntityId): Promise<Blob>;
}
