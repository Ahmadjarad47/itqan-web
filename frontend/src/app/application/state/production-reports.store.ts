import { effect, inject, Injectable, signal, Signal, untracked } from '@angular/core';
import { ToastService } from '@core/feedback/toast.service';
import {
  HierarchyReport,
  PoolQuery,
  PoolReport,
  ProductionReportsGateway,
  ScheduleItem,
  ScheduleQuery,
} from '@domain/ports/production-reports.gateway';
import { ReportsRevision } from './reports-revision';

/** Wait this long after the last change before reading a report again (a save often fires several signals). */
export const REPORT_DEBOUNCE_MS = 400;

/** What a screen shows of one report: the last good data, whether a read is running, and the last failure. */
export interface ReportView<T> {
  readonly data: Signal<T | null>;
  readonly loading: Signal<boolean>;
  readonly error: Signal<string | null>;
  /** True while the data held answers another query than the one asked for. */
  readonly outdated: Signal<boolean>;
  /** Reads the report again now. */
  reload(): Promise<void>;
}

/**
 * One server report. Reads again when its query changes (at once) or when `revision` moves (after the debounce);
 * an answer to an older read never replaces a newer one.
 */
class ReportLoader<Q, T> implements ReportView<T> {
  private readonly dataState = signal<T | null>(null);
  private readonly loadingState = signal(false);
  private readonly errorState = signal<string | null>(null);
  readonly data = this.dataState.asReadonly();
  readonly loading = this.loadingState.asReadonly();
  readonly error = this.errorState.asReadonly();
  private readonly outdatedState = signal(false);
  readonly outdated = this.outdatedState.asReadonly();
  private answered: string | undefined;

  /** The query the screen wants; `null` while the screen is closed (nothing is read). */
  readonly query = signal<Q | null>(null);

  private timer: ReturnType<typeof setTimeout> | undefined;
  private ticket = 0;
  private seenRevision = -1;

  constructor(
    private readonly read: (query: Q) => Promise<T>,
    private readonly failed: (message: string) => void,
    revision: Signal<number>,
  ) {
    effect(() => {
      const query = this.query();
      const rev = revision();
      untracked(() => {
        clearTimeout(this.timer);
        if (!query) {
          this.ticket++;
          this.loadingState.set(false);
          this.seenRevision = rev;
          return;
        }
        const moved = rev !== this.seenRevision && this.seenRevision !== -1;
        this.seenRevision = rev;
        if (moved && this.dataState()) this.timer = setTimeout(() => void this.run(query), REPORT_DEBOUNCE_MS);
        else void this.run(query);
      });
    });
  }

  async run(query: Q): Promise<void> {
    const ticket = ++this.ticket;
    const asked = JSON.stringify(query);
    if (this.answered !== undefined && asked !== this.answered) this.outdatedState.set(true);
    this.loadingState.set(true);
    try {
      const result = await this.read(query);
      if (ticket !== this.ticket) return;
      this.answered = asked;
      this.outdatedState.set(false);
      this.dataState.set(result);
      this.errorState.set(null);
    } catch (error) {
      if (ticket !== this.ticket) return;
      const message = error instanceof Error ? error.message : 'تعذّر تحميل البيانات.';
      this.errorState.set(message);
      this.failed(message);
    } finally {
      if (ticket === this.ticket) this.loadingState.set(false);
    }
  }

  /** Reads again now with the current query. */
  reload(): Promise<void> {
    const query = this.query();
    clearTimeout(this.timer);
    return query ? this.run(query) : Promise.resolve();
  }
}

/**
 * The server's read models for the organisation chart, the Gantt chart and the make pool.
 * A screen sets the query signal of its report while it is open and clears it when it closes.
 */
@Injectable({ providedIn: 'root' })
export class ProductionReportsStore {
  private readonly gateway = inject(ProductionReportsGateway);
  private readonly toast = inject(ToastService);
  private readonly reportsRevision = inject(ReportsRevision);

  /** Goes up when data the reports are built from changed. */
  readonly revision = this.reportsRevision.value;

  private readonly hierarchyLoader = this.loader<true, HierarchyReport>(() => this.gateway.hierarchy(), 'تعذّر تحميل الهيكل التنظيمي');
  private readonly scheduleLoader = this.loader<ScheduleQuery, readonly ScheduleItem[]>((q) => this.gateway.schedule(q), 'تعذّر تحميل مخطط جانت');
  private readonly poolLoader = this.loader<PoolQuery, PoolReport>((q) => this.gateway.pool(q), 'تعذّر تحميل حوض التصنيع');
  /** The pool without any filter: the numbers above the list (KPI cards) do not follow the project or the state chips. */
  private readonly poolTotalsLoader = this.loader<PoolQuery, PoolReport>((q) => this.gateway.pool(q), 'تعذّر تحميل حوض التصنيع');

  readonly hierarchy: ReportView<HierarchyReport> = this.hierarchyLoader;
  readonly schedule: ReportView<readonly ScheduleItem[]> = this.scheduleLoader;
  readonly pool: ReportView<PoolReport> = this.poolLoader;
  readonly poolTotals: ReportView<PoolReport> = this.poolTotalsLoader;

  /** Opens (`true`) or closes (`false`) the organisation chart. */
  watchHierarchy(open: boolean): void {
    this.hierarchyLoader.query.set(open ? true : null);
  }

  /** Reads the Gantt schedule for this query; `null` closes it. */
  watchSchedule(query: ScheduleQuery | null): void {
    this.scheduleLoader.query.set(query);
  }

  /** Reads the pool for this query; `null` closes it. */
  watchPool(query: PoolQuery | null): void {
    this.poolLoader.query.set(query);
    // The KPI cards cover every make component: they need their own read only while a project is chosen.
    this.poolTotalsLoader.query.set(query?.projectId ? { pageSize: 1 } : null);
  }

  /** Marks the data behind the reports as changed. */
  bump(): void {
    this.reportsRevision.bump();
  }

  private loader<Q, T>(read: (query: Q) => Promise<T>, failure: string): ReportLoader<Q, T> {
    return new ReportLoader(read, (message) => this.toast.error(failure, message), this.revision);
  }
}
