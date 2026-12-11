import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthorizationService } from '@application/auth/authorization.service';
import { PurchaseStore } from '@application/state/purchase.store';
import { ProjectInsightsQuery } from '@application/queries/project-insights.query';
import { BomStore } from '@application/state/bom.store';
import { CanDirective } from '@core/auth/can.directive';
import { ProjectStore } from '@application/state/project.store';
import { BomNode, DISCIPLINES, EntityId, levelTitle, UNIT_LABELS } from '@domain/models';
import { MoneyPipe, NumPipe, ArCountPipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { ProductVisual } from '@shared/ui/product-visual/product-visual';
import { ProgressBar, ProgressRing } from '@shared/ui/progress/progress';
import { AddComponentDialog } from '../shared/add-component-dialog';
import { DecisionBadge } from '../shared/decision-badge';
import { ProductionCopyDialog } from '../shared/production-copy-dialog';
import { VersionsBadge } from '../shared/versions-badge';
import { BomDiagram } from '../bom-diagram/bom-diagram';
import { NodeActions } from '../shared/node-actions';
import { ProjectModelsPanel } from '../hierarchy/project-models-panel';
import { NodeTasksDialog } from '../shared/node-tasks-dialog';

const CLICK_DELAY_MS = 230;

@Component({
  selector: 'app-bom-explorer-page',
  imports: [ArCountPipe, 
    RouterLink,
    CanDirective,
    Icon,
    ProductVisual,
    ProgressBar,
    ProgressRing,
    DecisionBadge,
    VersionsBadge,
    ProductionCopyDialog,
    EmptyState,
    AddComponentDialog,
    BomDiagram,
    NodeActions,
    NodeTasksDialog,
    ProjectModelsPanel,
    MoneyPipe,
    NumPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bom-explorer-page.html',
  styleUrl: './bom-explorer-page.scss',
})
export class BomExplorerPage {
  private readonly router = inject(Router);
  private readonly projects = inject(ProjectStore);
  protected readonly bom = inject(BomStore);
  protected readonly insights = inject(ProjectInsightsQuery);
  private readonly purchases = inject(PurchaseStore);
  private readonly auth = inject(AuthorizationService);

  /** Route param and query param bound through component input binding. */
  readonly projectId = input.required<EntityId>();
  readonly node = input<EntityId>();

  protected readonly unitLabels = UNIT_LABELS;
  protected readonly view = signal<'diagram' | 'cards'>('diagram');
  protected readonly adding = signal(false);
  protected readonly filter = signal('');
  protected readonly copying = signal(false);
  protected readonly tasksOpen = signal(false);
  protected readonly tasksNodeId = signal<EntityId | null>(null);
  private clickTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly project = computed(() => this.projects.find(this.projectId()));
  /** Part 19: where the list of this project's kind lives. */
  protected readonly listLink = computed(() => (this.project()?.kind === 'production' ? '/production-projects' : '/projects'));
  protected readonly currentId = computed(() => this.node() ?? this.project()?.rootNodeId ?? '');
  /** Undefined when `?node=` points outside the project in the route. */
  protected readonly current = computed(() => {
    const node = this.bom.find(this.currentId());
    return node?.projectId === this.projectId() ? node : undefined;
  });
  protected readonly path = computed(() => this.bom.tree().path(this.currentId()));
  protected readonly level = computed(() => Math.max(0, this.path().length - 1));
  protected readonly levelTitle = computed(() => levelTitle(this.level()));
  protected readonly childLevelTitle = computed(() => levelTitle(this.level() + 1));

  protected readonly children = computed(() => {
    const term = this.filter().trim();
    const items = this.bom.tree().children(this.currentId());
    return term ? items.filter((n) => n.name.includes(term) || n.code.toLowerCase().includes(term.toLowerCase())) : items;
  });

  protected readonly currentCost = computed(() => this.insights.nodes().get(this.currentId()));
  protected readonly currentProgress = computed(() => this.currentCost()?.progress ?? null);
  protected readonly lotSize = computed(() => this.insights.lotSize(this.currentId()));

  constructor() {
    this.insights.watch(() => this.projectId());
    // The components' menus link to their purchase requests.
    effect(() => {
      const id = this.projectId();
      untracked(() => {
        if (this.auth.can('procurement.view')) void this.purchases.loadForProject(id).catch(() => undefined);
      });
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.clickTimer));
  }

  protected childCount(id: EntityId): number {
    return this.bom.tree().children(id).length;
  }

  protected icon(node: BomNode): string {
    return DISCIPLINES[node.discipline].icon;
  }

  protected discipline(node: BomNode): string {
    return DISCIPLINES[node.discipline].label;
  }

  /** Single click drills down; a double click cancels it and opens the detail page. */
  protected onCardClick(node: BomNode): void {
    clearTimeout(this.clickTimer);
    this.clickTimer = setTimeout(() => {
      if (this.childCount(node.id)) this.drill(node.id);
      else this.openDetail(node.id);
    }, CLICK_DELAY_MS);
  }

  protected onCardDoubleClick(node: BomNode): void {
    clearTimeout(this.clickTimer);
    this.openDetail(node.id);
  }

  protected drill(nodeId: EntityId): void {
    this.filter.set('');
    const isRoot = nodeId === this.project()?.rootNodeId;
    void this.router.navigate(['/projects', this.projectId()], { queryParams: isRoot ? {} : { node: nodeId } });
  }

  protected goUp(): void {
    const parent = this.current()?.parentId;
    if (parent) this.drill(parent);
    else void this.router.navigate([this.listLink()]);
  }

  protected showTasks(nodeId: EntityId): void {
    clearTimeout(this.clickTimer);
    this.tasksNodeId.set(nodeId);
    this.tasksOpen.set(true);
  }

  protected openDetail(nodeId: EntityId): void {
    void this.router.navigate(['/projects', this.projectId(), 'items', nodeId]);
  }
}
