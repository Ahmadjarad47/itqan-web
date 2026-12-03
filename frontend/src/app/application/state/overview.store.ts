import { effect, inject, Injectable, untracked } from '@angular/core';
import { ToastService } from '@core/feedback/toast.service';
import { EntityId } from '@domain/models';
import { AnalyticsRange, DashboardAnalytics, MaterialPrice, NotificationList, OverviewGateway, ProjectCosting } from '@domain/ports/overview.gateway';
import { InventoryStore } from './inventory.store';
import { REPORT_REFRESH_DELAY_MS, Report } from './inventory-reports.store';
import { PurchaseStore } from './purchase.store';
import { ReportsRevision } from './reports-revision';
import { TaskStore } from './task.store';

export interface SimulationQuery {
  readonly projectId: EntityId;
  readonly prices: readonly MaterialPrice[];
}

/**
 * The figures the server computes over everything stored: the main dashboard, the bell and a project's cost and progress.
 * Every report in use is read again (after a short delay) when data it is built from changed.
 */
@Injectable({ providedIn: 'root' })
export class OverviewStore {
  private readonly gateway = inject(OverviewGateway);
  private readonly toast = inject(ToastService);

  /** The analytics dashboard; another range is another answer, so the previous one is not shown while it is read. */
  readonly dashboard = new Report<AnalyticsRange, DashboardAnalytics>((range) => this.gateway.analytics(range), this.failure('تعذّر تحميل لوحة القيادة'));
  /** Read in the background: a failure is shown inside the bell, not as a message on whatever screen is open. */
  readonly notifications = new Report<void, NotificationList>(() => this.gateway.notifications(), () => undefined);
  /** The open project's saved cost and progress, shared by its screens. */
  readonly costing = new Report<EntityId, ProjectCosting>((id) => this.gateway.costing(id), this.failure('تعذّر حساب التكلفة'));

  constructor() {
    const reports = inject(ReportsRevision);
    const purchases = inject(PurchaseStore);
    const inventory = inject(InventoryStore);
    const tasks = inject(TaskStore);
    let first = true;
    effect((onCleanup) => {
      reports.value();
      purchases.revision();
      inventory.revision();
      tasks.revision();
      if (first) {
        first = false;
        return;
      }
      const timer = setTimeout(() => untracked(() => this.refresh()), REPORT_REFRESH_DELAY_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }

  refresh(): void {
    void this.dashboard.reload();
    void this.notifications.reload();
    void this.costing.reload();
  }

  /**
   * A what-if calculation. Each screen gets its own, so simulated prices never reach the saved figures other screens show.
   * The last answer stays on screen while the same project is calculated again.
   */
  simulation(): Report<SimulationQuery, ProjectCosting> {
    return new Report<SimulationQuery, ProjectCosting>(
      (q) => (q.prices.length ? this.gateway.simulate(q.projectId, q.prices) : this.gateway.costing(q.projectId)),
      this.failure('تعذّر حساب التكلفة'),
      (q) => q.projectId,
    );
  }

  private failure(title: string): (message: string) => void {
    return (message) => this.toast.error(title, message);
  }
}
