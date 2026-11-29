import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthorizationService } from '@application/auth/authorization.service';
import { ProjectInsightsQuery } from '@application/queries/project-insights.query';
import { BomStore } from '@application/state/bom.store';
import { InventoryStore } from '@application/state/inventory.store';
import { ProjectStore } from '@application/state/project.store';
import { ToastService } from '@core/feedback/toast.service';
import { BomNode, EntityId, UNIT_LABELS } from '@domain/models';
import { CostLine, nextExpanded } from '@domain/rules';
import { parseNumber } from '@shared/forms/parse-number';
import { MoneyPipe, NumPipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { StatCard } from '@shared/ui/stat-card/stat-card';

interface CostRow {
  readonly line: CostLine;
  readonly node: BomNode;
  readonly depth: number;
  readonly hasChildren: boolean;
  readonly share: number;
}

@Component({
  selector: 'app-costing-page',
  imports: [RouterLink, PageHeader, StatCard, Icon, EmptyState, MoneyPipe, NumPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './costing-page.html',
  styleUrl: './costing-page.scss',
})
export class CostingPage {
  private readonly router = inject(Router);
  private readonly insights = inject(ProjectInsightsQuery);
  private readonly bom = inject(BomStore);
  protected readonly projects = inject(ProjectStore);
  protected readonly inventory = inject(InventoryStore);
  private readonly toast = inject(ToastService);

  /** Selected project from the `project` query parameter. */
  readonly project = input<EntityId>();

  private readonly auth = inject(AuthorizationService);
  protected readonly canSimulate = computed(() => this.auth.can('costing.simulate'));
  protected readonly unitLabels = UNIT_LABELS;
  protected readonly selectedId = computed(() => this.project() ?? this.projects.sorted()[0]?.id ?? '');
  protected readonly selected = computed(() => this.projects.find(this.selectedId()));
  protected readonly root = computed(() => this.insights.costByProject().get(this.selectedId()));

  /** What the user opened survives live changes of the data (only the nodes that no longer exist are dropped); another project starts over. */
  protected readonly expanded = linkedSignal<{ rootId: EntityId | null; tree: ReturnType<BomStore['tree']>; root: CostLine | undefined }, ReadonlySet<EntityId>>({
    source: () => ({ rootId: this.root()?.nodeId ?? null, tree: this.bom.tree(), root: this.root() }),
    computation: ({ rootId, tree, root }, previous) =>
      nextExpanded(
        rootId,
        previous && { root: previous.source.rootId, expanded: previous.value },
        (id) => !!tree.node(id),
        () => (root ? new Set([root.nodeId, ...root.children.map((child) => child.nodeId)]) : new Set<EntityId>()),
      ),
  });

  protected readonly rows = computed<CostRow[]>(() => {
    const root = this.root();
    if (!root) return [];
    const rows: CostRow[] = [];
    const visit = (line: CostLine, depth: number) => {
      const node = this.bom.find(line.nodeId);
      if (!node) return;
      rows.push({
        line,
        node,
        depth,
        hasChildren: line.children.length > 0,
        share: root.unitCost ? (line.extendedCost * this.bom.tree().quantityPerEndProduct(line.nodeId)) / line.quantity / root.unitCost : 0,
      });
      if (this.expanded().has(line.nodeId)) line.children.forEach((child) => visit(child, depth + 1));
    };
    visit(root, 0);
    return rows;
  });

  /** Totals per end product, split into material and processing cost across all levels. */
  protected readonly structure = computed(() => {
    const root = this.root();
    if (!root) return { material: 0, operations: 0 };
    let material = 0;
    let operations = 0;
    const tree = this.bom.tree();
    const visit = (line: CostLine) => {
      const factor = tree.quantityPerEndProduct(line.nodeId);
      material += line.ownMaterial * factor;
      operations += line.operationCost * factor;
      line.children.forEach(visit);
    };
    visit(root);
    return { material, operations };
  });

  protected readonly mainComponents = computed(() => {
    const root = this.root();
    if (!root) return [];
    const max = Math.max(1, ...root.children.map((c) => c.extendedCost));
    return root.children.map((line) => ({ line, node: this.bom.find(line.nodeId)!, ratio: line.extendedCost / max }));
  });

  /** Raw materials used anywhere in the selected project, for what-if price changes. */
  protected readonly projectMaterials = computed(() => {
    const ids = new Set<EntityId>();
    for (const node of this.bom.all()) {
      if (node.projectId !== this.selectedId()) continue;
      node.materials.forEach((m) => ids.add(m.materialId));
    }
    return this.inventory.all().filter((m) => ids.has(m.id));
  });

  protected selectProject(id: string): void {
    void this.router.navigate([], { queryParams: { project: id } });
  }

  protected toggle(id: EntityId): void {
    this.expanded.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected expandAll(): void {
    const root = this.root();
    if (root) this.expanded.set(new Set([root.nodeId, ...this.bom.tree().descendants(root.nodeId).map((n) => n.id)]));
  }

  protected collapseAll(): void {
    const root = this.root();
    if (root) this.expanded.set(new Set([root.nodeId]));
  }

  protected readonly resetting = signal(false);

  /** Drops the what-if prices: the cards are read again, so each unit cost is the one the server derives from its movements. */
  protected async resetFromServer(): Promise<void> {
    this.resetting.set(true);
    try {
      await Promise.all(this.projectMaterials().map((m) => this.inventory.refresh(m.id)));
      this.toast.info('أُعيدت الأسعار من الخادم');
    } catch (error) {
      this.toast.error('تعذّرت إعادة الأسعار', error instanceof Error ? error.message : undefined);
    } finally {
      this.resetting.set(false);
    }
  }

  protected setMaterialPrice(id: EntityId, raw: string): void {
    const unitCost = parseNumber(raw);
    if (unitCost !== null) this.inventory.update(id, { unitCost });
  }

  /** An emptied field clears the price; an invalid number keeps the stored one. */
  protected setBuyPrice(id: EntityId, input: HTMLInputElement): void {
    const price = parseNumber(input.value);
    if (price !== null || input.value === '') this.bom.update(id, { purchaseUnitPrice: price });
    input.value = String(this.bom.find(id)?.purchaseUnitPrice ?? '');
  }
}
