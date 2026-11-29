import { computed, inject, Injectable } from '@angular/core';
import { DataCoverage } from '@core/data/data-coverage';
import { PURCHASE_STAGES, currentStageIndex, diffDays, etaDelayDays, isPurchaseCompleted, todayIso } from '@domain/rules';
import { BomStore } from '../state/bom.store';
import { ProjectStore } from '../state/project.store';
import { PurchaseStore } from '../state/purchase.store';
import { RoutingStore } from '../state/routing.store';
import { TaskStore } from '../state/task.store';
import { ProjectInsightsQuery } from './project-insights.query';

@Injectable({ providedIn: 'root' })
export class DashboardQuery {
  private readonly projects = inject(ProjectStore);
  private readonly bom = inject(BomStore);
  private readonly purchases = inject(PurchaseStore);
  private readonly routing = inject(RoutingStore);
  private readonly tasks = inject(TaskStore);
  private readonly insights = inject(ProjectInsightsQuery);
  private readonly coverage = inject(DataCoverage);

  /** The figure, or null when one of the lists it is computed from is held only partly. */
  private known<T>(value: T, ...lists: readonly string[]): T | null {
    return this.coverage.isPartial(...lists) ? null : value;
  }

  readonly kpis = computed(() => {
    const today = todayIso();
    const openPurchases = this.purchases.all().filter((r) => !isPurchaseCompleted(r));
    const ops = this.routing.all();
    return {
      activeProjects: this.known(this.projects.all().filter((p) => p.status === 'active').length, 'projects'),
      totalProjects: this.known(this.projects.all().length, 'projects'),
      components: this.known(this.bom.all().length, 'bom'),
      openPurchases: this.known(openPurchases.length, 'purchases'),
      delayedPurchases: this.known(openPurchases.filter((r) => etaDelayDays(r, today) > 0).length, 'purchases'),
      runningOps: this.known(ops.filter((op) => !op.completed && op.earliestStart <= today).length, 'operations'),
      lateOps: this.known(ops.filter((op) => !op.completed && op.latestFinish < today).length, 'operations'),
      activeTasks: this.known(this.tasks.active().filter((t) => t.status === 'active').length, 'tasks'),
      pendingTasks: this.known(this.tasks.active().filter((t) => t.status === 'sent').length, 'tasks'),
    };
  });

  readonly projectCards = computed(() =>
    this.projects.sorted().map((project) => ({
      project,
      root: this.bom.find(project.rootNodeId),
      progress: this.known(this.insights.projectProgress(project.id), 'bom', 'operations', 'purchases'),
      unitCost: this.known(this.insights.costByProject().get(project.id)?.unitCost ?? 0, 'bom', 'operations', 'purchases', 'materials'),
      daysLeft: diffDays(todayIso(), project.dueDate),
      components: this.known(this.bom.all().filter((n) => n.projectId === project.id).length, 'bom'),
    })),
  );

  readonly purchaseFunnel = computed(() => {
    if (this.coverage.isPartial('purchases')) return null;
    const counts = new Array(PURCHASE_STAGES.length + 1).fill(0) as number[];
    for (const request of this.purchases.all()) counts[currentStageIndex(request)]++;
    const max = Math.max(1, ...counts);
    return [
      ...PURCHASE_STAGES.map((stage, i) => ({ label: stage.label, icon: stage.icon, count: counts[i], ratio: counts[i] / max })),
      { label: 'مكتمل ومستلم', icon: 'check-circle', count: counts.at(-1)!, ratio: counts.at(-1)! / max },
    ];
  });

  readonly sourcingSplit = computed(() => {
    if (this.coverage.isPartial('bom')) return null;
    const nodes = this.bom.all().filter((n) => n.parentId !== null);
    const make = nodes.filter((n) => n.decision === 'make').length;
    const buy = nodes.filter((n) => n.decision === 'buy').length;
    return { make, buy, undecided: nodes.length - make - buy, total: Math.max(1, nodes.length) };
  });

  readonly upcomingOperations = computed(() => {
    if (this.coverage.isPartial('operations')) return null;
    const today = todayIso();
    return this.routing
      .all()
      .filter((op) => !op.completed && diffDays(today, op.earliestStart) <= 7)
      .sort((a, b) => a.latestFinish.localeCompare(b.latestFinish))
      .slice(0, 7)
      .map((op) => ({ op, node: this.bom.find(op.nodeId), late: op.latestFinish < today }));
  });
}
