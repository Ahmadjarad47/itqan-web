import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { OPERATION_LOCATION_KEYS, OPERATION_LOCATIONS, PROJECT_STATUS_LABELS, ProjectStatus, TASK_STATUS_LABELS, TaskStatus } from '@domain/models';
import { AnalyticsRange, ANALYTICS_RANGES, Kpi, KpiKey } from '@domain/ports/overview.gateway';
import { ProjectCardPage } from '@domain/ports/project-cards';
import { diffDays, PURCHASE_STAGES, todayIso } from '@domain/rules';
import { formatMoney } from '@shared/pipes/format.pipes';
import { ChartSeries } from '@shared/ui/charts/time-chart';
import { DonutSlice } from '@shared/ui/charts/donut-chart';
import { AuthorizationService } from '../auth/authorization.service';
import { Report } from '../state/inventory-reports.store';
import { OverviewStore } from '../state/overview.store';
import { ProjectStore } from '../state/project.store';

/** How many project cards the dashboard shows; the projects screen pages through the rest. */
export const DASHBOARD_PROJECTS = 6;

const RANGE_KEY = 'erp101.dashboard.range';
const PROJECT_STATUSES: readonly ProjectStatus[] = ['planning', 'active', 'on-hold', 'completed'];
const TASK_STATUSES: readonly TaskStatus[] = ['sent', 'accepted', 'rejected', 'active', 'completed'];
const dayLabel = new Intl.DateTimeFormat('ar-SY-u-nu-latn', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** The analytics dashboard: every figure is computed by the server over everything stored, for the chosen period. */
@Injectable({ providedIn: 'root' })
export class DashboardQuery {
  private readonly overview = inject(OverviewStore);
  private readonly projects = inject(ProjectStore);
  private readonly auth = inject(AuthorizationService);

  readonly ranges = ANALYTICS_RANGES;
  readonly range = signal<AnalyticsRange>(readRange());
  readonly report = this.overview.dashboard;
  readonly cardsReport = new Report<void, ProjectCardPage>(
    () => this.projects.cards({ program: '' }, 1, DASHBOARD_PROJECTS),
    () => undefined,
  );

  /** The screen is open: reads the dashboard for the chosen period, again when it or the data changes, until destroyed. Call it in the constructor. */
  watch(): void {
    const seesProjects = this.auth.can('projects.view');
    this.report.attach();
    if (seesProjects) {
      this.cardsReport.attach();
      void this.cardsReport.load();
    }
    effect(() => {
      const range = this.range();
      untracked(() => void this.report.load(range));
    });
    let seen = this.report.data();
    effect(() => {
      const data = this.report.data();
      if (seen && data && data !== seen && data.range === seen.range) untracked(() => void this.cardsReport.reload());
      seen = data;
    });
    inject(DestroyRef).onDestroy(() => {
      this.report.detach();
      this.report.clear(); // the next employee to sign in must not see these figures
      if (seesProjects) {
        this.cardsReport.detach();
        this.cardsReport.clear();
      }
    });
  }

  setRange(range: AnalyticsRange): void {
    if (!ANALYTICS_RANGES.includes(range)) return;
    this.range.set(range);
    try {
      localStorage.setItem(RANGE_KEY, String(range));
    } catch {
      // private mode: the choice lasts for this visit only
    }
  }

  readonly figures = computed(() => this.report.data());

  /** The headline figures by key; a key the employee may not see is absent. */
  readonly kpis = computed(() => new Map<KpiKey, Kpi>((this.figures()?.kpis ?? []).map((k) => [k.key, k])));

  /** One label per bucket: its first day. */
  readonly labels = computed(() => {
    const figures = this.figures();
    if (!figures) return [];
    const from = Date.parse(`${figures.from}T00:00:00Z`);
    const count = Math.ceil(figures.range / figures.bucketDays);
    return Array.from({ length: count }, (_, i) => dayLabel.format(from + i * figures.bucketDays * 86_400_000));
  });

  readonly periodLabel = computed(() => {
    const range = this.range();
    return range === 7 ? 'آخر 7 أيام' : range === 30 ? 'آخر 30 يوماً' : 'آخر 90 يوماً';
  });

  readonly taskSeries = computed<ChartSeries[] | null>(() => {
    const tasks = this.figures()?.tasks;
    return tasks
      ? [
          { label: 'مهام مكتملة', values: tasks.completed.series, tone: 'primary' },
          { label: 'مهام جديدة', values: tasks.created.series, tone: 'accent' },
        ]
      : null;
  });

  readonly purchaseSeries = computed<ChartSeries[] | null>(() => {
    const purchases = this.figures()?.purchases;
    return purchases
      ? [
          { label: 'طلبات جديدة', values: purchases.opened.series, tone: 'accent' },
          { label: 'مستلمة', values: purchases.received.series, tone: 'primary' },
        ]
      : null;
  });

  readonly spendSeries = computed<ChartSeries[] | null>(() => {
    const spend = this.figures()?.purchases?.spend;
    return spend ? [{ label: 'قيمة أوامر الشراء', values: spend.series, tone: 'info' }] : null;
  });

  readonly operationSeries = computed<ChartSeries[] | null>(() => {
    const operations = this.figures()?.operations;
    return operations ? [{ label: 'عمليات منجزة', values: operations.completed.series, tone: 'success' }] : null;
  });

  readonly sourcingSlices = computed<DonutSlice[] | null>(() => {
    const c = this.figures()?.components;
    return c
      ? [
          { label: 'تصنيع (MAKE)', value: c.make, tone: 'primary' },
          { label: 'شراء (BUY)', value: c.buy, tone: 'accent' },
          { label: 'تجميع (ASSEMBLE)', value: c.assemble ?? 0, tone: 'info' },
          { label: 'بانتظار القرار', value: c.undecided, tone: 'muted' },
        ]
      : null;
  });

  readonly taskSlices = computed<DonutSlice[] | null>(() => {
    const byStatus = this.figures()?.tasks?.byStatus;
    const tones = ['info', 'accent', 'danger', 'primary', 'success'] as const;
    return byStatus ? TASK_STATUSES.map((status, i) => ({ label: TASK_STATUS_LABELS[status], value: byStatus[i] ?? 0, tone: tones[i] })) : null;
  });

  readonly locationSlices = computed<DonutSlice[] | null>(() => {
    const byLocation = this.figures()?.operations?.byLocation;
    const tones = ['primary', 'accent', 'info'] as const;
    return byLocation
      ? OPERATION_LOCATION_KEYS.map((key, i) => ({ label: OPERATION_LOCATIONS[key].label, value: byLocation[i] ?? 0, tone: tones[i] }))
      : null;
  });

  readonly projectSlices = computed<DonutSlice[] | null>(() => {
    const byStatus = this.figures()?.projects?.byStatus;
    const tones = ['accent', 'primary', 'warning', 'success'] as const;
    return byStatus ? PROJECT_STATUSES.map((status, i) => ({ label: PROJECT_STATUS_LABELS[status], value: byStatus[i] ?? 0, tone: tones[i] })) : null;
  });

  readonly purchaseFunnel = computed(() => {
    const counts = this.figures()?.purchases?.stages;
    if (!counts) return null;
    const max = Math.max(1, ...counts);
    const labels = [...PURCHASE_STAGES.map(({ label, icon }) => ({ label, icon })), { label: 'مكتمل ومستلم', icon: 'check-circle' }];
    return labels.map((stage, i) => ({ ...stage, count: counts[i] ?? 0, ratio: (counts[i] ?? 0) / max }));
  });

  /** How many items need attention, across the sections the employee sees. */
  readonly attentionCount = computed(() => {
    const f = this.figures();
    return (f?.purchases?.late ?? 0) + (f?.operations?.late ?? 0) + (f?.tasks?.overdue ?? 0);
  });

  readonly projectCards = computed(() =>
    (this.cardsReport.data()?.items ?? []).map((project) => ({ project, daysLeft: diffDays(todayIso(), project.dueDate) })),
  );

  readonly formatMoney = (value: number) => formatMoney(value, true);
}

function readRange(): AnalyticsRange {
  try {
    const stored = Number(localStorage.getItem(RANGE_KEY));
    return (ANALYTICS_RANGES as readonly number[]).includes(stored) ? (stored as AnalyticsRange) : 30;
  } catch {
    return 30;
  }
}
