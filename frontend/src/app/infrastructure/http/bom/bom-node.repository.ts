import { Injectable } from '@angular/core';
import { BomNode, CustomFieldValue, Discipline, EntityId, MaterialAssignment, SourcingDecision, Unit } from '@domain/models';
import { BomNodeDraft, BomNodeRepository } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api-error';
import { HttpRepository, ifMatch, PagedDto } from '../http-repository';
import { firstOf, MAX_PROJECTS } from '../load-limits';

/** Fields both the tree list and the full component carry. The list leaves out description, materials and custom fields. */
interface NodeDto {
  id: string;
  projectId?: string;
  parentId: string | null;
  code: string;
  name: string;
  description?: string;
  discipline: Discipline;
  ownerId: string | null;
  quantity: number;
  unit: Unit;
  decision: SourcingDecision | null;
  purchaseUnitPrice: number | null;
  materials?: { materialId: string; quantity: number }[];
  imageId?: string | null;
  customFields?: Record<string, CustomFieldValue> | null;
  createdAt?: string;
  version: number;
}

interface TreeDto {
  projectId: string;
  nodes: NodeDto[];
}

@Injectable({ providedIn: 'root' })
export class HttpBomNodeRepository extends HttpRepository<BomNode, NodeDto, BomNodeDraft> implements BomNodeRepository {
  protected readonly path = '/nodes';
  private projectOfTree = '';

  protected fromDto(dto: NodeDto): BomNode {
    return {
      id: dto.id,
      projectId: dto.projectId ?? this.projectOfTree,
      parentId: dto.parentId,
      code: dto.code,
      name: dto.name,
      description: dto.description ?? '',
      discipline: dto.discipline,
      ownerId: dto.ownerId,
      quantity: dto.quantity,
      unit: dto.unit,
      image: null,
      imageId: dto.imageId ?? null,
      decision: dto.decision,
      purchaseUnitPrice: dto.purchaseUnitPrice,
      attachments: [],
      materials: (dto.materials ?? []).map((m): MaterialAssignment => ({ materialId: m.materialId, quantity: m.quantity })),
      customFields: dto.customFields ?? {},
      createdAt: (dto.createdAt ?? '').slice(0, 10),
      version: dto.version,
    };
  }

  protected toCreate(draft: BomNodeDraft): unknown {
    return {
      code: draft.code || null,
      name: draft.name,
      description: draft.description,
      discipline: draft.discipline,
      ownerId: draft.ownerId,
      quantity: draft.quantity,
      unit: draft.unit,
    };
  }

  protected toUpdate(entity: BomNode): unknown {
    return {
      code: entity.code,
      name: entity.name,
      description: entity.description,
      discipline: entity.discipline,
      ownerId: entity.ownerId,
      quantity: entity.quantity,
      unit: entity.unit,
    };
  }

  async forProject(projectId: EntityId): Promise<BomNode[]> {
    const tree = await firstValueFrom(this.http.get<TreeDto>(`${API_BASE}/projects/${projectId}/tree`));
    this.projectOfTree = tree.projectId;
    return tree.nodes.map((node) => this.fromDto({ ...node, projectId: tree.projectId }));
  }

  /** Every project's tree (one call per project; the tree comes back flat, depth first). */
  override async getAll(): Promise<BomNode[]> {
    const projects = await firstValueFrom(this.http.get<PagedDto<{ id: string }>>(`${API_BASE}/projects?page=1&pageSize=200`));
    const trees = await Promise.all(firstOf(this.coverage, 'bom', projects.items, MAX_PROJECTS, projects.total).map((p) => firstValueFrom(this.http.get<TreeDto>(`${API_BASE}/projects/${p.id}/tree`))));
    return trees.flatMap((tree) => {
      this.projectOfTree = tree.projectId;
      return tree.nodes.map((node) => this.fromDto({ ...node, projectId: tree.projectId }));
    });
  }

  override async create(draft: BomNodeDraft): Promise<BomNode> {
    return this.fromDto(await firstValueFrom(this.http.post<NodeDto>(this.url(`/${draft.parentId}/children`), this.toCreate(draft))));
  }

  /**
   * Saves the fields that changed on top of the server's current copy (the tree list does not carry every field,
   * so the screen's copy must never be written back whole). Data and the sourcing decision are separate endpoints.
   */
  async updateFields(node: BomNode, changes: Partial<BomNode>): Promise<BomNode> {
    let saved = await this.get(node.id);
    const core = ['code', 'name', 'description', 'discipline', 'ownerId', 'quantity', 'unit'] as const;
    if (core.some((key) => key in changes)) {
      const next = { ...saved, ...Object.fromEntries(core.filter((key) => key in changes).map((key) => [key, changes[key]])) } as BomNode;
      saved = this.fromDto(await firstValueFrom(this.http.put<NodeDto>(this.url(`/${node.id}`), this.toUpdate(next), { headers: ifMatch(saved.version) })));
    }
    if ('decision' in changes || 'purchaseUnitPrice' in changes) {
      const decision = 'decision' in changes ? (changes.decision ?? null) : saved.decision;
      const price = 'purchaseUnitPrice' in changes ? (changes.purchaseUnitPrice ?? null) : saved.purchaseUnitPrice;
      saved = this.fromDto(
        await firstValueFrom(this.http.put<NodeDto>(this.url(`/${node.id}/decision`), { decision, purchaseUnitPrice: price }, { headers: ifMatch(saved.version) })),
      );
    }
    return saved;
  }

  async setMaterials(node: BomNode, materials: readonly MaterialAssignment[]): Promise<BomNode> {
    return this.fromDto(
      await firstValueFrom(
        this.http.put<NodeDto>(this.url(`/${node.id}/materials`), { materials: materials.map((m) => ({ materialId: m.materialId, quantity: m.quantity })) }, { headers: ifMatch(await this.versionOf(node)) }),
      ),
    );
  }

  async setImage(node: BomNode, picture: Blob): Promise<BomNode> {
    const form = new FormData();
    form.append('file', picture, 'picture.webp');
    return this.fromDto(await firstValueFrom(this.http.put<NodeDto>(this.url(`/${node.id}/image`), form, { headers: ifMatch(await this.versionOf(node)) })));
  }

  async removeImage(node: BomNode): Promise<BomNode> {
    return this.fromDto(await firstValueFrom(this.http.delete<NodeDto>(this.url(`/${node.id}/image`), { headers: ifMatch(await this.versionOf(node)) })));
  }

  imageBlob(nodeId: EntityId): Promise<Blob> {
    return firstValueFrom(this.http.get(this.url(`/${nodeId}/image`), { responseType: 'blob' }));
  }

  async suggestCode(parentId: EntityId): Promise<string> {
    const result = await firstValueFrom(this.http.get<{ code: string } | string>(this.url(`/${parentId}/suggested-code`)));
    return typeof result === 'string' ? result : result.code;
  }
}
