import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { EntityId } from '@domain/models';
import { AnalyticsRange, DashboardAnalytics, MaterialPrice, NotificationList, OverviewGateway, ProjectCosting } from '@domain/ports/overview.gateway';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api-error';

/** REST adapter of the server's cross-module figures; the replies already have the port's shape. */
@Injectable({ providedIn: 'root' })
export class HttpOverviewGateway extends OverviewGateway {
  private readonly http = inject(HttpClient);

  analytics(range: AnalyticsRange): Promise<DashboardAnalytics> {
    return firstValueFrom(this.http.get<DashboardAnalytics>(`${API_BASE}/dashboard/analytics`, { params: { range } }));
  }

  notifications(): Promise<NotificationList> {
    return firstValueFrom(this.http.get<NotificationList>(`${API_BASE}/notifications`));
  }

  costing(projectId: EntityId): Promise<ProjectCosting> {
    return firstValueFrom(this.http.get<ProjectCosting>(`${API_BASE}/projects/${projectId}/costing`));
  }

  simulate(projectId: EntityId, prices: readonly MaterialPrice[]): Promise<ProjectCosting> {
    return firstValueFrom(this.http.post<ProjectCosting>(`${API_BASE}/projects/${projectId}/costing/simulate`, { materialPrices: prices }));
  }
}
