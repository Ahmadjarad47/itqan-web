import { computed, effect, inject, Injectable } from '@angular/core';
import { Attachment, BomNode, EntityId, MaterialAssignment } from '@domain/models';
import { BomNodeDraft, BomNodeRepository } from '@domain/ports/repositories';
import { BomTree } from '@domain/rules';
import { AttachmentStore } from './attachment.store';
import { RemoteEntityStore } from './entity-store';

export type NewBomNode = Pick<BomNode, 'name' | 'discipline' | 'quantity' | 'unit'> &
  Partial<Pick<BomNode, 'description' | 'code' | 'image' | 'ownerId'>>;

@Injectable({ providedIn: 'root' })
export class BomStore extends RemoteEntityStore<BomNode, BomNodeDraft> {
  protected readonly repository = inject(BomNodeRepository);
  protected override readonly feedsReports = true;
  protected override readonly customFieldEntity = 'bomNode' as const;

  private readonly files = inject(AttachmentStore);

  /** Component id → id of the picture whose bytes are on screen. */
  private readonly shown = new Map<EntityId, string>();
  private readonly fetching = new Set<string>();
  /** File lists read from the server (as opposed to the empty list of a command's reply): they replace what is on screen. */
  private readonly freshLists = new WeakSet<readonly Attachment[]>();

  constructor() {
    super();
    // A component's picture is fetched once (the browser caches it), whenever a component with a picture the screen lacks appears.
    effect(() => {
      for (const node of this.all()) {
        if (node.imageId && this.shown.get(node.id) !== node.imageId && !this.fetching.has(node.imageId)) void this.fetchPicture(node.id, node.imageId);
      }
    });
  }

  readonly tree = computed(() => new BomTree(this.all()));

  protected override normalize(node: BomNode): BomNode {
    return { ...node, ownerId: node.ownerId ?? null };
  }

  protected override merge(saved: BomNode, current: BomNode | undefined): BomNode {
    const keepsPicture = !!saved.imageId && this.shown.get(saved.id) === saved.imageId;
    return { ...saved, image: keepsPicture ? (current?.image ?? null) : null, attachments: this.freshLists.has(saved.attachments) ? saved.attachments : (current?.attachments ?? saved.attachments) };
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
      const [full, attachments] = await Promise.all([this.repository.get(id), this.files.list({ type: 'bom-node', id }).catch(() => undefined)]);
      const current = this.find(id);
      if (attachments) this.freshLists.add(attachments);
      this.adopt(this.merge(this.normalize({ ...full, attachments: attachments ?? current?.attachments ?? [] }), current));
    } catch {
      // The record may have been deleted meanwhile; the next load puts the screen right.
    }
  }

  protected override async fetchOne(id: EntityId): Promise<BomNode> {
    const [full, attachments] = await Promise.all([this.repository.get(id), this.files.list({ type: 'bom-node', id }).catch(() => undefined)]);
    if (attachments) this.freshLists.add(attachments);
    return attachments ? { ...full, attachments } : full;
  }

  /** The projects whose trees screens have opened. */
  private readonly openedProjects = new Set<EntityId>();

  /** Brings in a project's tree. Components already held are left as they are. */
  async loadProject(projectId: EntityId): Promise<void> {
    const nodes = await (this.repository as BomNodeRepository).forProject(projectId);
    this.openedProjects.add(projectId);
    this.remember(nodes.filter((node) => !this.find(node.id)));
  }

  /** Trees are never read all together: loading again re-reads the opened ones. */
  protected override async fetchAll(): Promise<BomNode[]> {
    const repository = this.repository as BomNodeRepository;
    const trees = await Promise.all([...this.openedProjects].map((id) => repository.forProject(id)));
    this.shown.clear(); // the fresh records carry no picture yet
    return trees.flat();
  }

  override reset(): void {
    this.openedProjects.clear();
    this.shown.clear();
    super.reset();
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

  /** Uploads the picked files to the component; they show once the server has them. */
  async addAttachments(id: EntityId, picked: readonly Attachment[]): Promise<number> {
    const saved = await this.files.upload({ type: 'bom-node', id }, picked);
    if (saved.length) this.replaceLocalWith(id, (node) => ({ ...node, attachments: [...node.attachments, ...saved] }));
    return saved.length;
  }

  async removeAttachment(id: EntityId, attachmentId: EntityId): Promise<void> {
    const file = this.find(id)?.attachments.find((a) => a.id === attachmentId);
    if (file && (await this.files.remove(file))) this.replaceLocalWith(id, (node) => ({ ...node, attachments: node.attachments.filter((a) => a.id !== attachmentId) }));
  }

  /** Replaces the component's picture: the picked one shows at once, the server keeps the bytes. */
  setImage(id: EntityId, picture: Blob, preview: string): void {
    this.command(id, { image: preview }, async (latest) => {
      const saved = await this.repository.setImage(latest, picture);
      if (saved.imageId) this.shown.set(id, saved.imageId);
      return saved;
    });
  }

  removeImage(id: EntityId): void {
    this.command(id, { image: null, imageId: null }, (latest) => this.repository.removeImage(latest));
    this.shown.delete(id);
  }

  private async fetchPicture(nodeId: EntityId, imageId: string): Promise<void> {
    this.fetching.add(imageId);
    try {
      const url = URL.createObjectURL(await this.repository.imageBlob(nodeId));
      const current = this.find(nodeId);
      if (current?.imageId === imageId) {
        if (current.image?.startsWith('blob:')) URL.revokeObjectURL(current.image);
        this.shown.set(nodeId, imageId);
        this.replaceLocal(nodeId, { ...current, image: url });
      } else {
        URL.revokeObjectURL(url);
      }
    } catch {
      // The generated visual stays; the next load tries again.
    } finally {
      this.fetching.delete(imageId);
    }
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
