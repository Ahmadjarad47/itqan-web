import { EntityId } from '../models/common';
import { Folder, FolderSummary } from '../models/folder';

/** Port to a component's folders (spec 18). Changes carry the folder version as If-Match. */
export abstract class FolderGateway {
  abstract list(ownerId: EntityId): Promise<Folder[]>;
  /** Top-level folder and file counts per component (D10); components the caller may not see are left out. */
  abstract summary(ownerIds: readonly EntityId[]): Promise<FolderSummary[]>;
  abstract create(ownerId: EntityId, parentId: EntityId | null, name: string): Promise<Folder>;
  abstract rename(folder: Folder, name: string): Promise<Folder>;
  abstract move(folder: Folder, parentId: EntityId | null): Promise<Folder>;
  abstract remove(folder: Folder): Promise<void>;
}
