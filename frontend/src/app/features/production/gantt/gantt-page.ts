import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { BomStore } from '@application/state/bom.store';
import { ProductionReportsStore } from '@application/state/production-reports.store';
import { ProjectStore } from '@application/state/project.store';
import { EntityId, IsoDate } from '@domain/models';
import { ScheduleItem } from '@domain/ports/production-reports.gateway';
import { addDays, diffDays, maxDate, minDate, parseIsoDate, todayIso } from '@domain/rules';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { PageHeader } from '@shared/ui/page-header/page-header';

type BarState = 'done' | 'active' | 'late' | 'planned' | 'external';

interface GanttBar {
  readonly item: ScheduleItem;
  readonly offset: number;
  readonly span: number;
  readonly state: BarState;
  readonly progress: number;
  readonly label: string;
}

interface GanttGroup {
  readonly nodeId: EntityId;
  readonly code: string;
  readonly name: string;
  readonly level: number;
  readonly offset: number;
  readonly span: number;
  readonly bars: readonly GanttBar[];
}

const monthFormat = new Intl.DateTimeFormat('ar-SY-u-nu-latn', { month: 'long', year: 'numeric' });

/** How far back and ahead of today the chart draws (about 3 and 5 years). */
export const MAX_PAST_DAYS = 3 * 366;
export const MAX_FUTURE_DAYS = 5 * 366;

/** A bar's offset and span cut to the drawn days (a bar wholly outside them gets span 0). */
export function clipToRange(offset: number, span: number, length: number): { offset: number; span: number } {
  const from = Math.max(0, offset);
  const to = Math.min(length, offset + span);
  return { offset: Math.min(from, length), span: Math.max(0, to - from) };
}

@Component({
  selector: 'app-gantt-page',
  imports: [RouterLink, PageHeader, Icon, EmptyState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './gantt-page.html',
  styleUrl: './gantt-page.scss',
})
export class GanttPage {
  private readonly router = inject(Router);
  private readonly bom = inject(BomStore);
  protected readonly reports = inject(ProductionReportsStore);
  protected readonly projects = inject(ProjectStore);

  protected readonly today = todayIso();
  protected readonly projectFilter = signal('');
  protected readonly levelFilter = signal('all');
  protected readonly componentFilter = signal('');
  protected readonly hideCompleted = signal(false);
  protected readonly dayWidth = signal(30);

  protected readonly legend: { state: BarState; label: string }[] = [
    { state: 'done', label: 'منجزة' },
    { state: 'active', label: 'قيد التنفيذ' },
    { state: 'late', label: 'متأخرة' },
    { state: 'planned', label: 'مخططة' },
    { state: 'external', label: 'خارجية' },
  ];

  /** The server's schedule of the chosen project (every project when none is chosen). */
  private readonly schedule = computed(() => this.reports.schedule.data() ?? []);
  protected readonly loaded = computed(() => this.reports.schedule.data() !== null);

  protected readonly componentOptions = computed(() => {
    const nodes = new Map<EntityId, { id: EntityId; code: string; name: string }>();
    for (const item of this.schedule()) nodes.set(item.nodeId, { id: item.nodeId, code: item.nodeCode, name: item.nodeName });
    return [...nodes.values()].sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }));
  });

  /**
   * What the server does not filter: the component's level, a component with everything under it, and finished operations.
   * The level comes from the loaded product tree.
   */
  private readonly filteredOps = computed(() => {
    const tree = this.bom.tree();
    const level = this.levelFilter();
    const component = this.componentFilter();
    const scope = component ? new Set([component, ...tree.descendants(component).map((n) => n.id)]) : null;
    return this.schedule().filter((op) => {
      if (scope && !scope.has(op.nodeId)) return false;
      if (this.hideCompleted() && op.completed) return false;
      if (level !== 'all') {
        if (level === '3' ? op.nodeLevel < 3 : op.nodeLevel !== +level) return false;
      }
      return true;
    });
  });

  /**
   * The drawn days: every operation plus today, kept inside {@link MAX_PAST_DAYS} before and {@link MAX_FUTURE_DAYS}
   * after today. One cell is drawn per day, so a far-off or mistyped date (year 1, year 9999) must not build millions of them.
   */
  protected readonly range = computed(() => {
    const ops = this.filteredOps();
    const earliest = addDays(this.today, -MAX_PAST_DAYS);
    const latest = addDays(this.today, MAX_FUTURE_DAYS);
    const from = addDays(minDate([...ops.map((op) => op.earliestStart), this.today]) ?? this.today, -2);
    const to = addDays(maxDate([...ops.map((op) => op.latestFinish), this.today]) ?? this.today, 3);
    const start = from < earliest ? earliest : from;
    const end = to > latest ? latest : to;
    return { start, length: diffDays(start, end) + 1, clipped: from < earliest || to > latest };
  });

  protected readonly days = computed(() => {
    const { start, length } = this.range();
    return Array.from({ length }, (_, i) => {
      const iso = addDays(start, i);
      const date = parseIsoDate(iso);
      const weekday = date.getDay();
      return { iso, day: date.getDate(), weekend: weekday === 5 || weekday === 6, today: iso === this.today };
    });
  });

  protected readonly months = computed(() => {
    const result: { label: string; span: number }[] = [];
    for (const day of this.days()) {
      const label = monthFormat.format(parseIsoDate(day.iso));
      const last = result.at(-1);
      if (last?.label === label) result[result.length - 1] = { label, span: last.span + 1 };
      else result.push({ label, span: 1 });
    }
    return result;
  });

  protected readonly todayOffset = computed(() => diffDays(this.range().start, this.today));

  /** Bars grouped by component, in the server's order (project code, component code, sequence). */
  protected readonly groups = computed<GanttGroup[]>(() => {
    const { start, length } = this.range();
    const byNode = new Map<EntityId, ScheduleItem[]>();
    for (const op of this.filteredOps()) {
      const list = byNode.get(op.nodeId) ?? [];
      list.push(op);
      byNode.set(op.nodeId, list);
    }
    return [...byNode.entries()].map(([nodeId, ops]) => {
      const groupStart = minDate(ops.map((o) => o.earliestStart))!;
      const groupEnd = maxDate(ops.map((o) => o.latestFinish))!;
      return {
        nodeId,
        code: ops[0].nodeCode,
        name: ops[0].nodeName,
        level: ops[0].nodeLevel,
        ...clipToRange(diffDays(start, groupStart), diffDays(groupStart, groupEnd) + 1, length),
        bars: ops.map((op) => this.toBar(op, start, length)),
      };
    });
  });

  constructor() {
    // "A component with everything under it" needs that component's product tree.
    effect(() => {
      const component = this.componentFilter();
      const projectId = this.schedule().find((item) => item.nodeId === component)?.projectId;
      if (projectId) untracked(() => void this.bom.loadProject(projectId).catch(() => undefined));
    });
    effect(() => this.reports.watchSchedule({ projectId: this.projectFilter() || null }));
    inject(DestroyRef).onDestroy(() => this.reports.watchSchedule(null));
  }

  /** «Done» and «late» are the server's verdicts; only the split of the rest by place and today's date is drawn here. */
  private toBar(op: ScheduleItem, start: IsoDate, length: number): GanttBar {
    const state: BarState = op.completed
      ? 'done'
      : op.late
        ? 'late'
        : op.location === 'external'
          ? 'external'
          : op.earliestStart <= this.today
            ? 'active'
            : 'planned';
    return {
      item: op,
      ...clipToRange(diffDays(start, op.earliestStart), diffDays(op.earliestStart, op.latestFinish) + 1, length),
      state,
      progress: op.progressPercent,
      label: `${op.sequence} — ${op.name} · ${op.location === 'company' ? 'داخل الشركة' : op.executor} · ${op.progressPercent}%`,
    };
  }

  protected setProject(id: string): void {
    this.projectFilter.set(id);
    this.componentFilter.set('');
  }

  protected zoom(delta: number): void {
    this.dayWidth.update((w) => Math.min(64, Math.max(14, w + delta)));
  }

  protected open(nodeId: string): void {
    void this.router.navigate(['/production/routing', nodeId]);
  }

  protected reload(): void {
    void this.reports.schedule.reload();
  }
}
