import { computed, inject, Injectable } from '@angular/core';
import { Attachment, BomNode, EntityId, MaterialAssignment } from '@domain/models';
import { BomNodeDraft, BomNodeRepository } from '@domain/ports/repositories';
import { BomTree } from '@domain/rules';
import { RemoteEntityStore } from './entity-store';

export type NewBomNode = Pick<BomNode, 'name' | 'discipline' | 'quantity' | 'unit'> &
  Partial<Pick<BomNode, 'description' | 'code' | 'image' | 'ownerId'>>;

@Injectable({ providedIn: 'root' })
export class BomStore extends RemoteEntityStore<BomNode, BomNodeDraft> {
  protected readonly repository = inject(BomNodeRepository);
  protected override readonly customFieldEntity = 'bomNode' as const;

  readonly tree = computed(() => new BomTree(this.all()));

  protected override normalize(node: BomNode): BomNode {
    return { ...node, ownerId: node.ownerId ?? null };
  }

  /** Adds a component under `parentId`; the server numbers it when no code is given. */
  addChild(parentId: EntityId, data: NewBomNode): Promise<BomNode> {
    return this.add({
      parentId,
      code: data.code?.trim() ?? '',
      name: data.name,
      description: data.description ?? '',
      discipline: data.discipline,
      ownerId: data.ownerId ?? null,
      quantity: data.quantity,
      unit: data.unit,
    });
  }

  /** The server creates a project's level 0 node together with the project: bring it in. */
  async adoptRoot(rootNodeId: EntityId): Promise<BomNode> {
    return this.adopt(await this.repository.get(rootNodeId));
  }

  /** Reads one component in full (description, materials, custom fields) when its screen opens. */
  async refresh(id: EntityId): Promise<void> {
    try {
      const full = this.normalize(await this.repository.get(id));
      const current = this.find(id);
      // Keep what the server does not hold yet (files are wired in their own part).
      this.adopt(current ? { ...full, image: current.image, attachments: current.attachments } : full);
    } catch {
      // The record may have been deleted meanwhile; the next load puts the screen right.
    }
  }

  /** Suggests a hierarchical code such as ATL-2.3.1 for a new child. */
  nextChildCode(parentId: EntityId): string {
    const tree = this.tree();
    const parent = tree.node(parentId)!;
    const index = tree.children(parentId).length + 1;
    if (parent.parentId === null) {
      return `${parent.code.split('-')[0]}-${index}`;
    }
    return `${parent.code}.${index}`;
  }

  update(id: EntityId, changes: Partial<Omit<BomNode, 'id' | 'projectId' | 'parentId' | 'version'>>): void {
    this.command(id, changes, (latest) => this.repository.updateFields(latest, changes));
  }

  addAttachments(id: EntityId, attachments: readonly Attachment[]): void {
    this.replaceLocalWith(id, (node) => ({ ...node, attachments: [...node.attachments, ...attachments] }));
  }

  removeAttachment(id: EntityId, attachmentId: EntityId): void {
    this.replaceLocalWith(id, (node) => ({ ...node, attachments: node.attachments.filter((a) => a.id !== attachmentId) }));
  }

  setMaterials(id: EntityId, materials: readonly MaterialAssignment[]): void {
    this.command(id, { materials }, (latest) => this.repository.setMaterials(latest, materials));
  }

  /** Removes the node together with its whole subtree. The server deletes the subtree from its top node. */
  async removeSubtree(id: EntityId): Promise<EntityId[]> {
    const ids = new Set([id, ...this.tree().descendants(id).map((node) => node.id)]);
    return (await this.drop((node) => ids.has(node.id))) ? [...ids] : [];
  }

  /** The server deleted the project's components with it: drop them from the screen only. */
  forgetProject(projectId: EntityId): void {
    this.state.update((items) => items.filter((node) => node.projectId !== projectId));
  }

  private replaceLocalWith(id: EntityId, change: (node: BomNode) => BomNode): void {
    const current = this.find(id);
    if (current) this.replaceLocal(id, change(current));
  }
}
