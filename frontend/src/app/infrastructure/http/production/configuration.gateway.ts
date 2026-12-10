import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  ClassificationDraft,
  ConfigurationPreview,
  ConfigurationSelection,
  ContractDraft,
  EntityId,
  NodeImpact,
  NodeVersion,
  Paged,
  ProductionOrder,
  ProductionOrderRow,
  ProductionOrderStatus,
  ProductionUnit,
  ProjectItem,
  RelatedCompatibility,
  SerialPart,
  VersionPair,
} from '@domain/models';
import { ConfigurationGateway } from '@domain/ports/configuration.gateway';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api-error';
import { ifMatch } from '../http-repository';

// The server's JSON already has the shape of the models (camelCase, kebab-case enums); the adapter fills what a response may leave out
// and carries each record's version, which is the ETag the next change sends back.

function params(values: Record<string, string | number | undefined>): HttpParams {
  let result = new HttpParams();
  for (const [key, value] of Object.entries(values)) if (value !== undefined && value !== '') result = result.set(key, String(value));
  return result;
}

type OrderDto = Partial<ProductionOrder> & { id: string; version: number };

@Injectable({ providedIn: 'root' })
export class HttpConfigurationGateway extends ConfigurationGateway {
  private readonly http = inject(HttpClient);

  async items(projectId: EntityId): Promise<ProjectItem[]> {
    const items = await firstValueFrom(this.http.get<(Omit<ProjectItem, 'currentVersion'> & { currentVersion?: string | null })[]>(`${API_BASE}/projects/${projectId}/items`));
    return items.map((item) => ({ ...item, currentVersion: item.currentVersion ?? null }));
  }

  async classify(nodeId: EntityId, nodeVersion: number, draft: ClassificationDraft): Promise<void> {
    await firstValueFrom(
      this.http.put(
        `${API_BASE}/nodes/${nodeId}/classification`,
        {
          variability: draft.variability,
          criteria: draft.criteria,
          note: draft.note,
          influenceRole: draft.influenceRole,
          compatibility: draft.compatibility ?? null,
        },
        { headers: ifMatch(nodeVersion) },
      ),
    );
  }

  async versions(nodeId: EntityId): Promise<NodeVersion[]> {
    const versions = await firstValueFrom(this.http.get<(Omit<NodeVersion, 'current'> & { current?: boolean })[]>(`${API_BASE}/nodes/${nodeId}/versions`));
    return versions.map((version) => ({ ...version, current: version.current ?? false }));
  }

  addVersion(nodeId: EntityId, description: string, materialId: EntityId | null, compatibility: readonly RelatedCompatibility[]): Promise<NodeVersion> {
    return firstValueFrom(this.http.post<NodeVersion>(`${API_BASE}/nodes/${nodeId}/versions`, { description, materialId, compatibility }));
  }

  updateVersion(version: NodeVersion, description: string, materialId: EntityId | null, retired: boolean): Promise<NodeVersion> {
    return firstValueFrom(
      this.http.put<NodeVersion>(`${API_BASE}/versions/${version.id}`, { description, materialId, retired }, { headers: ifMatch(version.version) }),
    );
  }

  async removeVersion(version: NodeVersion): Promise<void> {
    await firstValueFrom(this.http.delete(`${API_BASE}/versions/${version.id}`, { headers: ifMatch(version.version) }));
  }

  async setCurrentVersion(nodeId: EntityId, nodeVersion: number, versionId: EntityId): Promise<void> {
    await firstValueFrom(this.http.put(`${API_BASE}/nodes/${nodeId}/current-version`, { versionId }, { headers: ifMatch(nodeVersion) }));
  }

  impacts(projectId: EntityId): Promise<NodeImpact[]> {
    return firstValueFrom(this.http.get<NodeImpact[]>(`${API_BASE}/projects/${projectId}/impacts`));
  }

  addImpact(projectId: EntityId, influencerNodeId: EntityId, affectedNodeId: EntityId, description: string, pairs: readonly VersionPair[]): Promise<NodeImpact> {
    return firstValueFrom(this.http.post<NodeImpact>(`${API_BASE}/projects/${projectId}/impacts`, { influencerNodeId, affectedNodeId, description, pairs }));
  }

  async removeImpact(impact: NodeImpact): Promise<void> {
    await firstValueFrom(this.http.delete(`${API_BASE}/impacts/${impact.id}`, { headers: ifMatch(impact.version) }));
  }

  setCompatibility(impact: NodeImpact, pairs: readonly VersionPair[]): Promise<NodeImpact> {
    return firstValueFrom(this.http.put<NodeImpact>(`${API_BASE}/impacts/${impact.id}/compatibility`, { pairs }, { headers: ifMatch(impact.version) }));
  }

  async resolve(projectId: EntityId, selections: readonly ConfigurationSelection[], quantity: number): Promise<ConfigurationPreview> {
    const dto = await firstValueFrom(
      this.http.post<Partial<ConfigurationPreview>>(`${API_BASE}/projects/${projectId}/configurations/resolve`, { selections, quantity }),
    );
    return {
      components: dto.components ?? [],
      complete: dto.complete ?? false,
      requirements: dto.requirements ?? [],
      unchecked: dto.unchecked ?? [],
      warnings: dto.warnings ?? [],
    };
  }

  async signContract(projectId: EntityId, draft: ContractDraft): Promise<ProductionOrder> {
    return this.toOrder(
      await firstValueFrom(
        this.http.post<OrderDto>(`${API_BASE}/projects/${projectId}/production-orders`, {
          selections: draft.selections,
          quantity: draft.quantity,
          name: draft.name,
          contractRef: draft.contractRef,
          contractDate: draft.contractDate,
        }),
      ),
    );
  }

  orders(query: { projectId?: EntityId; status?: ProductionOrderStatus; q?: string; page: number; pageSize: number }): Promise<Paged<ProductionOrderRow>> {
    return firstValueFrom(this.http.get<Paged<ProductionOrderRow>>(`${API_BASE}/production-orders`, { params: params(query) }));
  }

  async order(id: EntityId): Promise<ProductionOrder> {
    return this.toOrder(await firstValueFrom(this.http.get<OrderDto>(`${API_BASE}/production-orders/${id}`)));
  }

  reserveAgain(order: ProductionOrder): Promise<ProductionOrder> {
    return this.act(order, 'reserve');
  }

  start(order: ProductionOrder, acknowledgeShortage: boolean): Promise<ProductionOrder> {
    return this.act(order, 'start', { acknowledgeShortage });
  }

  cancel(order: ProductionOrder): Promise<ProductionOrder> {
    return this.act(order, 'cancel');
  }

  release(order: ProductionOrder): Promise<ProductionOrder> {
    return this.act(order, 'release');
  }

  units(query: { state?: string; projectId?: EntityId; page: number; pageSize: number }): Promise<Paged<ProductionUnit>> {
    return firstValueFrom(this.http.get<Paged<ProductionUnit>>(`${API_BASE}/production/units`, { params: params(query) }));
  }

  async unitParts(unitId: EntityId): Promise<SerialPart[]> {
    const dto = await firstValueFrom(this.http.get<{ parts: SerialPart[] }>(`${API_BASE}/serial-units/${unitId}/items`));
    return dto.parts;
  }

  private async act(order: ProductionOrder, action: string, body: object = {}): Promise<ProductionOrder> {
    const headers: HttpHeaders = ifMatch(order.version);
    return this.toOrder(await firstValueFrom(this.http.post<OrderDto>(`${API_BASE}/production-orders/${order.id}/${action}`, body, { headers })));
  }

  private toOrder(dto: OrderDto): ProductionOrder {
    return {
      id: dto.id,
      number: dto.number ?? '',
      projectId: dto.projectId ?? '',
      projectCode: dto.projectCode ?? '',
      modelId: dto.modelId ?? '',
      modelCode: dto.modelCode ?? '',
      modelName: dto.modelName ?? '',
      quantity: dto.quantity ?? 0,
      contractRef: dto.contractRef ?? '',
      contractDate: dto.contractDate ?? '',
      status: dto.status ?? 'reserved',
      reservations: dto.reservations ?? [],
      shortages: dto.shortages ?? [],
      warnings: dto.warnings ?? [],
      unchecked: dto.unchecked ?? [],
      serials: dto.serials ?? [],
      version: dto.version,
    };
  }
}
