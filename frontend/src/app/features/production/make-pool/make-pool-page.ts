import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ProjectInsightsQuery } from '@application/queries/project-insights.query';
import { BomStore } from '@application/state/bom.store';
import { ProductionReportsStore } from '@application/state/production-reports.store';
import { ProjectStore } from '@application/state/project.store';
import { PoolCounts, PoolItem, PoolState } from '@domain/ports/production-reports.gateway';
import { ArDatePipe, MoneyPipe, NumPipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { ProductVisual } from '@shared/ui/product-visual/product-visual';
import { ProgressBar } from '@shared/ui/progress/progress';
import { StatCard } from '@shared/ui/stat-card/stat-card';

type PoolFilter = 'all' | PoolState;

const NO_COUNTS: PoolCounts = { all: 0, unplanned: 0, running: 0, late: 0, done: 0 };

@Component({
  selector: 'app-make-pool-page',
  imports: [RouterLink, PageHeader, StatCard, Icon, ProductVisual, ProgressBar, EmptyState, MoneyPipe, NumPipe, ArDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './make-pool-page.html',
  styleUrl: './make-pool-page.scss',
})
export class MakePoolPage {
  private readonly router = inject(Router);
  private readonly bom = inject(BomStore);
  private readonly insights = inject(ProjectInsightsQuery);
  protected readonly reports = inject(ProductionReportsStore);
  protected readonly projects = inject(ProjectStore);

  protected readonly projectFilter = signal('');
  protected readonly filter = signal<PoolFilter>('all');
  protected readonly filters: { key: PoolFilter; label: string }[] = [
    { key: 'all', label: 'الكل' },
    { key: 'unplanned', label: 'بلا مسار' },
    { key: 'running', label: 'قيد التنفيذ' },
    { key: 'late', label: 'متأخرة' },
    { key: 'done', label: 'منجزة' },
  ];

  protected readonly loaded = computed(() => this.reports.pool.data() !== null);

  /** The chip numbers: the server counts them for the chosen project, whatever the state chip is. */
  protected readonly counts = computed(() => this.reports.pool.data()?.counts ?? NO_COUNTS);

  /** The rows: the server filtered them by project and state and sorted them by component code. */
  protected readonly rows = computed(() =>
    (this.reports.pool.data()?.items ?? []).map((item) => ({
      item,
      node: this.bom.find(item.nodeId),
      // The report carries no cost: it comes from the loaded product tree.
      cost: this.insights.costByNode().get(item.nodeId)?.operationCost ?? 0,
    })),
  );

  /** The cards above the list cover every make component, so they do not follow the filters. */
  protected readonly totals = computed(() => {
    const report = this.reports.poolTotals.data() ?? this.reports.pool.data();
    const items: readonly PoolItem[] = report?.items ?? [];
    return {
      components: report?.counts.all ?? 0,
      operations: items.reduce((sum, i) => sum + i.operationCount, 0),
      hours: items.reduce((sum, i) => sum + i.plannedHours, 0),
      external: items.reduce((sum, i) => sum + i.externalOperations, 0),
    };
  });

  constructor() {
    effect(() => this.reports.watchPool({ projectId: this.projectFilter() || null, state: this.filter() === 'all' ? null : (this.filter() as PoolState) }));
    inject(DestroyRef).onDestroy(() => this.reports.watchPool(null));
  }

  protected open(nodeId: string): void {
    void this.router.navigate(['/production/routing', nodeId]);
  }

  protected reload(): void {
    void this.reports.pool.reload();
  }
}
