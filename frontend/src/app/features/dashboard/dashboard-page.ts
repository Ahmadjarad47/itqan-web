import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DashboardQuery } from '@application/queries/dashboard.query';
import { BomStore } from '@application/state/bom.store';
import { SessionStore } from '@application/state/session.store';
import { CanDirective } from '@core/auth/can.directive';
import { PROJECT_STATUS_LABELS, TASK_STATUS_LABELS } from '@domain/models';
import { AnalyticsRange, KpiKey } from '@domain/ports/overview.gateway';
import { ArDatePipe, MoneyPipe, ArCountPipe } from '@shared/pipes/format.pipes';
import { DonutChart } from '@shared/ui/charts/donut-chart';
import { TimeChart } from '@shared/ui/charts/time-chart';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { ProductVisual } from '@shared/ui/product-visual/product-visual';
import { ProgressBar, ProgressRing } from '@shared/ui/progress/progress';
import { SkeletonCard } from '@shared/ui/skeleton/skeleton';
import { StatCard } from '@shared/ui/stat-card/stat-card';

@Component({
  selector: 'app-dashboard-page',
  imports: [ArCountPipe, 
    RouterLink,
    CanDirective,
    StatCard,
    Icon,
    ProgressRing,
    ProgressBar,
    ProductVisual,
    TimeChart,
    DonutChart,
    EmptyState,
    SkeletonCard,
    MoneyPipe,
    ArDatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.scss',
})
export class DashboardPage {
  protected readonly dashboard = inject(DashboardQuery);
  protected readonly bom = inject(BomStore);
  protected readonly session = inject(SessionStore);
  protected readonly statusLabels = PROJECT_STATUS_LABELS;
  protected readonly taskStatusLabels = TASK_STATUS_LABELS;
  protected readonly rangeNames: Record<AnalyticsRange, string> = { 7: '7 أيام', 30: '30 يوماً', 90: '90 يوماً' };

  /** First load of this period: placeholders instead of empty cards. */
  protected readonly loading = computed(() => !this.dashboard.figures() && !this.dashboard.report.error());

  constructor() {
    this.dashboard.watch();
    // The shown projects' top components are read when not held, for their pictures.
    effect(() => {
      const shown = this.dashboard.projectCards();
      untracked(() => shown.filter((card) => card.project.rootImageId).forEach((card) => void this.bom.ensure(card.project.rootNodeId)));
    });
  }

  protected kpi(key: KpiKey) {
    return this.dashboard.kpis().get(key);
  }

  /** Arrow keys move through the period buttons, as in any radio group. */
  protected onRangeKey(event: KeyboardEvent, current: AnalyticsRange): void {
    const ranges = this.dashboard.ranges;
    const step = event.key === 'ArrowLeft' ? 1 : event.key === 'ArrowRight' ? -1 : 0; // right-to-left
    if (!step) return;
    event.preventDefault();
    const next = ranges[(ranges.indexOf(current) + step + ranges.length) % ranges.length];
    this.dashboard.setRange(next);
    (event.currentTarget as HTMLElement).parentElement?.querySelector<HTMLElement>(`[data-range="${next}"]`)?.focus();
  }
}
