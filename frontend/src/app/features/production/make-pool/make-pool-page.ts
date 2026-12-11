import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthorizationService } from '@application/auth/authorization.service';
import { BomStore } from '@application/state/bom.store';
import { ProductionReportsStore } from '@application/state/production-reports.store';
import { ProjectStore } from '@application/state/project.store';
import { PoolCounts, PoolState } from '@domain/ports/production-reports.gateway';
import { ArDatePipe, MoneyPipe, NumPipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { Pager } from '@shared/ui/pager/pager';
import { ProductVisual } from '@shared/ui/product-visual/product-visual';
import { ProgressBar } from '@shared/ui/progress/progress';
import { StatCard } from '@shared/ui/stat-card/stat-card';

type PoolFilter = 'all' | PoolState;

const NO_COUNTS: PoolCounts = { all: 0, unplanned: 0, running: 0, late: 0, done: 0 };

@Component({
  selector: 'app-make-pool-page',
  imports: [RouterLink, PageHeader, StatCard, Icon, ProductVisual, ProgressBar, EmptyState, MoneyPipe, NumPipe, ArDatePipe, Pager],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './make-pool-page.html',
  styleUrl: './make-pool-page.scss',
})
export class MakePoolPage {
  private readonly router = inject(Router);
  private readonly bom = inject(BomStore);
  protected readonly reports = inject(ProductionReportsStore);
  protected readonly projects = inject(ProjectStore);
  /** The cost column is for costing.view only (the server sends no cost to others). */
  private readonly auth = inject(AuthorizationService);
  protected readonly seesCost = computed(() => this.auth.can('costing.view'));

  protected readonly projectFilter = signal('');
  protected readonly filter = signal<PoolFilter>('all');
  protected readonly pageSize = 25;
  protected readonly page = signal(1);
  /** The asked page is not on screen yet. */
  protected readonly waiting = computed(() => this.reports.pool.loading() && (this.reports.pool.outdated() || !this.reports.pool.data()));
  protected readonly total = computed(() => this.reports.pool.data()?.total ?? 0);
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

  /** The rows of the shown page: the server filtered them by project and state, sorted them by component code and costed them. */
  protected readonly rows = computed(() =>
    (this.reports.pool.outdated() ? [] : (this.reports.pool.data()?.items ?? [])).map((item) => ({
      item,
      // The picture shows when the app already holds the component.
      node: this.bom.find(item.nodeId),
    })),
  );

  /** The cards above the list cover every make component, so they do not follow the filters. */
  protected readonly totals = computed(() => {
    const unfiltered = this.projectFilter() ? this.reports.poolTotals.data() : this.reports.pool.data();
    const totals = unfiltered?.totals;
    return {
      components: totals?.components ?? null,
      operations: totals?.operations ?? null,
      hours: totals?.plannedHours ?? null,
      external: totals?.externalOperations ?? null,
    };
  });

  protected choose(filter: PoolFilter): void {
    this.filter.set(filter);
    this.page.set(1);
  }

  protected chooseProject(projectId: string): void {
    this.projectFilter.set(projectId);
    this.page.set(1);
  }

  constructor() {
    effect(() =>
      this.reports.watchPool({
        projectId: this.projectFilter() || null,
        state: this.filter() === 'all' ? null : (this.filter() as PoolState),
        page: this.page(),
        pageSize: this.pageSize,
      }),
    );
    // Components left the filter and the shown page no longer exists: show the last one.
    effect(() => {
      const data = this.reports.pool.data();
      if (!data || data.page !== this.page() || data.items.length || this.page() === 1) return;
      this.page.set(Math.max(1, Math.ceil(data.total / this.pageSize)));
    });
    inject(DestroyRef).onDestroy(() => this.reports.watchPool(null));
  }

  protected open(nodeId: string): void {
    void this.router.navigate(['/production/routing', nodeId]);
  }

  protected reload(): void {
    void this.reports.pool.reload();
  }
}
