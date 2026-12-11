import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, linkedSignal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthorizationService } from '@application/auth/authorization.service';
import { BomStore } from '@application/state/bom.store';
import { InventoryStore } from '@application/state/inventory.store';
import { REPORT_REFRESH_DELAY_MS } from '@application/state/inventory-reports.store';
import { OverviewStore } from '@application/state/overview.store';
import { PurchaseStore } from '@application/state/purchase.store';
import { ReportsRevision } from '@application/state/reports-revision';
import { ProjectStore } from '@application/state/project.store';
import { EntityId, UNIT_LABELS } from '@domain/models';
import { NodeCosting } from '@domain/ports/overview.gateway';
import { nextExpanded } from '@domain/rules';
import { parseNumber } from '@shared/forms/parse-number';
import { MoneyPipe, NumPipe, ArCountPipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { StatCard } from '@shared/ui/stat-card/stat-card';

interface CostRow {
  readonly node: NodeCosting;
  readonly hasChildren: boolean;
}

@Component({
  selector: 'app-costing-page',
  imports: [ArCountPipe, RouterLink, PageHeader, StatCard, Icon, EmptyState, MoneyPipe, NumPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './costing-page.html',
  styleUrl: './costing-page.scss',
})
export class CostingPage {
  private readonly router = inject(Router);
  private readonly overview = inject(OverviewStore);
  private readonly bom = inject(BomStore);
  protected readonly projects = inject(ProjectStore);

  /** Selected project from the `project` query parameter. */
  readonly project = input<EntityId>();

  private readonly auth = inject(AuthorizationService);
  protected readonly canSimulate = computed(() => this.auth.can('costing.simulate'));
  protected readonly unitLabels = UNIT_LABELS;
  protected readonly selectedId = computed(() => this.project() ?? this.projects.sorted()[0]?.id ?? '');
  protected readonly selected = computed(() => this.projects.find(this.selectedId()));

  /** This screen's own calculation: what-if prices are sent with it and saved nowhere. */
  protected readonly report = this.overview.simulation();
  /** What-if unit costs by material; another project starts without them. */
  protected readonly prices = linkedSignal<string, ReadonlyMap<EntityId, number>>({
    source: () => this.selectedId(),
    computation: () => new Map<EntityId, number>(),
  });
  protected readonly simulating = computed(() => this.prices().size > 0);

  protected readonly data = computed(() => {
    const data = this.report.data();
    return data?.projectId === this.selectedId() ? data : undefined;
  });
  protected readonly root = computed(() => this.data()?.nodes[0]);
  private readonly childrenOf = computed(() => {
    const map = new Map<EntityId, NodeCosting[]>();
    for (const node of this.data()?.nodes ?? []) {
      if (node.parentId) map.set(node.parentId, [...(map.get(node.parentId) ?? []), node]);
    }
    return map;
  });

  /** What the user opened survives live changes of the data (only the nodes that no longer exist are dropped); another project starts over. */
  protected readonly expanded = linkedSignal<{ rootId: EntityId | null; ids: ReadonlySet<EntityId>; top: readonly EntityId[] }, ReadonlySet<EntityId>>({
    source: () => {
      const root = this.root();
      return {
        rootId: root?.nodeId ?? null,
        ids: new Set(this.data()?.nodes.map((n) => n.nodeId)),
        top: root ? [root.nodeId, ...(this.childrenOf().get(root.nodeId) ?? []).map((n) => n.nodeId)] : [],
      };
    },
    computation: ({ rootId, ids, top }, previous) =>
      nextExpanded(
        rootId,
        previous && { root: previous.source.rootId, expanded: previous.value },
        (id) => ids.has(id),
        () => new Set<EntityId>(top),
      ),
  });

  protected readonly rows = computed<CostRow[]>(() => {
    const rows: CostRow[] = [];
    const visit = (node: NodeCosting) => {
      const children = this.childrenOf().get(node.nodeId) ?? [];
      rows.push({ node, hasChildren: children.length > 0 });
      if (this.expanded().has(node.nodeId)) children.forEach(visit);
    };
    const root = this.root();
    if (root) visit(root);
    return rows;
  });

  protected readonly mainComponents = computed(() => {
    const root = this.root();
    const items = root ? (this.childrenOf().get(root.nodeId) ?? []) : [];
    const max = Math.max(1, ...items.map((c) => c.extendedCost ?? 0));
    return items.map((node) => ({ node, ratio: (node.extendedCost ?? 0) / max }));
  });

  constructor() {
    this.report.attach();
    inject(DestroyRef).onDestroy(() => this.report.detach());

    const revisions = [inject(ReportsRevision).value, inject(InventoryStore).revision, inject(PurchaseStore).revision];
    let shown = '';
    // Read at once for another project; after a pause for typed prices and for changes to the data.
    effect((onCleanup) => {
      const projectId = this.selectedId();
      const prices = [...this.prices()].map(([materialId, unitCost]) => ({ materialId, unitCost }));
      revisions.forEach((revision) => revision());
      if (!projectId) return;
      const wait = projectId === shown ? REPORT_REFRESH_DELAY_MS : 0;
      const timer = setTimeout(() => {
        shown = projectId;
        void this.report.load({ projectId, prices });
      }, wait);
      onCleanup(() => clearTimeout(timer));
    });
    // The tree itself is needed to save a purchase price from the table.
    effect(() => {
      const id = this.selectedId();
      if (id) untracked(() => void this.bom.loadProject(id).catch(() => undefined));
    });
  }

  protected percent(part: number | null, whole: number | null): number | null {
    return part === null || !whole ? null : (part / whole) * 100;
  }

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
    this.expanded.set(new Set(this.data()?.nodes.map((n) => n.nodeId)));
  }

  protected collapseAll(): void {
    const root = this.root();
    if (root) this.expanded.set(new Set([root.nodeId]));
  }

  /** Drops the what-if prices: the calculation uses the saved unit costs again. */
  protected resetPrices(): void {
    this.prices.set(new Map());
  }

  protected setMaterialPrice(id: EntityId, raw: string): void {
    const unitCost = parseNumber(raw);
    if (unitCost !== null) this.prices.update((current) => new Map(current).set(id, unitCost));
  }

  /** An emptied field clears the price; an invalid number keeps the stored one. */
  protected async setBuyPrice(row: NodeCosting, input: HTMLInputElement): Promise<void> {
    const raw = input.value;
    const price = parseNumber(raw);
    if (price === null && raw !== '') {
      input.value = String(row.purchaseUnitPrice ?? '');
      return;
    }
    if (await this.bom.ensure(row.nodeId)) this.bom.update(row.nodeId, { purchaseUnitPrice: price });
  }
}
