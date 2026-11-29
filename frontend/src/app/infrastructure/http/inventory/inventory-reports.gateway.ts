import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { EntityId } from '@domain/models';
import {
  CriticalItem,
  ExpiringLot,
  HistoryFilter,
  LedgerPage,
  InventoryDashboard,
  InventoryReportsGateway,
  MaterialLedger,
  MovingItem,
  SimilarMaterial,
  StagnantItem,
  SuggestionPage,
} from '@domain/ports/inventory-reports.gateway';
import { SuggestionFilter, SupplyRequestFilter, SupplyRequestPage } from '@domain/ports/supply-requests';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api-error';

/** The server's text limit for the duplicate check. */
const SIMILAR_MAX_LENGTH = 200;

/**
 * REST adapter of the inventory reports. The server sends numbers and dates in the shape the port declares
 * (enums as kebab-case text, dates as `yyyy-MM-dd`), so the replies are used as they come.
 */
@Injectable({ providedIn: 'root' })
export class HttpInventoryReportsGateway extends InventoryReportsGateway {
  private readonly http = inject(HttpClient);

  private get<T>(path: string, params: Record<string, string | number | boolean | null | undefined> = {}): Promise<T> {
    let query = new HttpParams();
    // An empty filter is no filter.
    for (const [key, value] of Object.entries(params)) if (value !== null && value !== undefined && value !== '') query = query.set(key, String(value));
    return firstValueFrom(this.http.get<T>(`${API_BASE}${path}`, { params: query }));
  }

  dashboard(): Promise<InventoryDashboard> {
    return this.get('/inventory/dashboard');
  }

  critical(warehouseId: EntityId | null): Promise<CriticalItem[]> {
    return this.get('/inventory/reports/critical', { warehouseId });
  }

  expiring(warehouseId: EntityId | null, days: number): Promise<ExpiringLot[]> {
    return this.get('/inventory/reports/expiring', { warehouseId, days });
  }

  moving(warehouseId: EntityId | null, days: number, limit: number): Promise<MovingItem[]> {
    return this.get('/inventory/reports/moving', { warehouseId, days, limit });
  }

  stagnant(warehouseId: EntityId | null, days: number): Promise<StagnantItem[]> {
    return this.get('/inventory/reports/stagnant', { warehouseId, days });
  }

  supplySuggestions(filter: SuggestionFilter, page: number, pageSize: number): Promise<SuggestionPage> {
    return this.get('/inventory/supply-suggestions', { ...filter, q: filter.q?.trim(), page, pageSize });
  }

  supplyRequests(filter: SupplyRequestFilter, page: number, pageSize: number): Promise<SupplyRequestPage> {
    return this.get('/inventory/supply-requests', { ...filter, q: filter.q?.trim(), page, pageSize });
  }

  ledger(materialId: EntityId): Promise<MaterialLedger> {
    return this.get(`/materials/${materialId}/ledger`);
  }

  history(materialId: EntityId, filter: HistoryFilter, page: number, pageSize: number): Promise<LedgerPage> {
    return this.get(`/materials/${materialId}/history`, { type: filter.type, incoming: filter.incoming || null, page, pageSize });
  }

  similar(text: string): Promise<SimilarMaterial[]> {
    return this.get('/materials/similar', { text: text.trim().slice(0, SIMILAR_MAX_LENGTH) });
  }
}
