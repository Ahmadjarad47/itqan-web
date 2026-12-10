import { EntityId } from './common';

/** A folder of a component's files; the server sends the whole tree flat, `parentId` null = top level. */
export interface Folder {
  readonly id: EntityId;
  readonly parentId: EntityId | null;
  readonly name: string;
  /** Direct sub-folders. */
  readonly folderCount: number;
  /** Direct files. */
  readonly fileCount: number;
  /** Server version, sent as If-Match. */
  readonly version: number;
}

/** Read helpers over a flat folder list. */
export class FolderTree {
  private readonly byId = new Map<EntityId, Folder>();
  private readonly byParent = new Map<EntityId | null, Folder[]>();

  constructor(readonly folders: readonly Folder[]) {
    for (const folder of folders) {
      this.byId.set(folder.id, folder);
      const siblings = this.byParent.get(folder.parentId) ?? [];
      siblings.push(folder);
      this.byParent.set(folder.parentId, siblings);
    }
    for (const list of this.byParent.values()) list.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  }

  find(id: EntityId | null): Folder | undefined {
    return id ? this.byId.get(id) : undefined;
  }

  children(parentId: EntityId | null): readonly Folder[] {
    return this.byParent.get(parentId) ?? [];
  }

  /** From the top level down to the folder, inclusive. */
  path(id: EntityId | null): readonly Folder[] {
    const path: Folder[] = [];
    let current = this.find(id);
    while (current) {
      path.unshift(current);
      current = this.find(current.parentId);
    }
    return path;
  }

  /** Every folder below the given one, at any depth. */
  descendants(id: EntityId): readonly Folder[] {
    const out: Folder[] = [];
    const walk = (parent: EntityId) => {
      for (const child of this.children(parent)) {
        out.push(child);
        walk(child.id);
      }
    };
    walk(id);
    return out;
  }

  /** The folder and everything below it: where it cannot be moved to. */
  subtreeIds(id: EntityId): Set<EntityId> {
    return new Set([id, ...this.descendants(id).map((f) => f.id)]);
  }

  /** Files under a folder at any depth (direct files of it and of all its descendants). */
  fileTotal(id: EntityId): number {
    return (this.find(id)?.fileCount ?? 0) + this.descendants(id).reduce((sum, f) => sum + f.fileCount, 0);
  }

  /** Folders whose name contains the text, plus their ancestors, so a filtered tree stays connected. */
  matching(text: string): Set<EntityId> {
    const needle = text.trim().toLowerCase();
    const keep = new Set<EntityId>();
    if (!needle) return keep;
    for (const folder of this.folders) {
      if (!folder.name.toLowerCase().includes(needle)) continue;
      for (const step of this.path(folder.id)) keep.add(step.id);
    }
    return keep;
  }
}

export const FOLDER_NAME_MAX = 120;

/** Spec 18 D1: 1–120 characters, none of `/ \ : * ? " < > |` or control characters. Null when the name is fine. */
export function folderNameError(raw: string): string | null {
  const name = raw.trim();
  if (!name) return 'اسم الفولدر مطلوب';
  if (name.length > FOLDER_NAME_MAX) return `الحد الأقصى ${FOLDER_NAME_MAX} حرفاً`;
  // eslint-disable-next-line no-control-regex
  if (/[/\\:*?"<>|\u0000-\u001f]/.test(name)) return 'الاسم يحتوي على رمز غير مسموح: / \\ : * ? " < > |';
  return null;
}

/** Top-level counts of one component's own folders and files (spec 18 D10, `GET folders/summary`). */
export interface FolderSummary {
  readonly ownerId: EntityId;
  readonly folderCount: number;
  readonly fileCount: number;
}
