import { computed, DestroyRef, effect, inject, Injectable, untracked } from '@angular/core';
import { EntityId } from '@domain/models';
import { NodeCosting, RouteStepCosting } from '@domain/ports/overview.gateway';
import { BomStore } from '../state/bom.store';
import { OverviewStore } from '../state/overview.store';
import { ProjectStore } from '../state/project.store';

/** The open project's cost and progress as the server computes them, looked up by component and operation. */
@Injectable({ providedIn: 'root' })
export class ProjectInsightsQuery {
  private readonly projects = inject(ProjectStore);
  private readonly bom = inject(BomStore);
  private readonly overview = inject(OverviewStore);

  readonly report = this.overview.costing;

  readonly nodes = computed(() => new Map<EntityId, NodeCosting>((this.report.data()?.nodes ?? []).map((n) => [n.nodeId, n])));

  readonly operations = computed(
    () =>
      new Map<EntityId, RouteStepCosting>(
        (this.report.data()?.nodes ?? []).flatMap((n) => n.operations.map((o) => [o.operationId, o] as const)),
      ),
  );

  /** Bought components with no purchase price: while there is one, the costs are incomplete. */
  readonly missingPrices = computed(() => this.report.data()?.missingPrices.length ?? 0);

  /**
   * A screen starts to show a project's figures: reads them (and the project's tree, which the first load may not hold)
   * until the screen is destroyed. Call it in the constructor.
   */
  watch(projectId: () => EntityId | undefined): void {
    this.report.attach();
    effect(() => {
      const id = projectId();
      if (!id) return;
      untracked(() => {
        void this.report.load(id);
        void this.bom.loadProject(id).catch(() => undefined);
      });
    });
    inject(DestroyRef).onDestroy(() => this.report.detach());
  }

  /** Units of a component required for the whole production order of its project. */
  lotSize(nodeId: EntityId): number {
    const node = this.bom.find(nodeId);
    const project = this.projects.find(node?.projectId);
    if (!node || !project) return 1;
    return project.productionQuantity * this.bom.tree().quantityPerEndProduct(nodeId);
  }
}
