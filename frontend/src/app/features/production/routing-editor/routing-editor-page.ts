import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthorizationService } from '@application/auth/authorization.service';
import { ProjectInsightsQuery } from '@application/queries/project-insights.query';
import { BomStore } from '@application/state/bom.store';
import { ProjectStore } from '@application/state/project.store';
import { RoutingStore, WorkstationStore } from '@application/state/routing.store';
import { DepartmentStore } from '@application/state/organization.store';
import { ProductionUseCase } from '@application/use-cases/production.use-case';
import { CanDirective } from '@core/auth/can.directive';
import { ConfirmService } from '@core/feedback/confirm.service';
import { ToastService } from '@core/feedback/toast.service';
import { EntityId, OperationGroup, RoutingOperation, UNIT_LABELS } from '@domain/models';
import { todayIso } from '@domain/rules';
import { ArDatePipe, MoneyPipe, NumPipe, ArCountPipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';
import { ProductVisual } from '@shared/ui/product-visual/product-visual';
import { ProgressBar, ProgressRing } from '@shared/ui/progress/progress';
import { LineRouteDialog } from './line-route-dialog';
import { OperationForm } from './operation-form';

@Component({
  selector: 'app-routing-editor-page',
  imports: [ArCountPipe, RouterLink, CanDirective, Icon, Modal, ProductVisual, ProgressBar, ProgressRing, EmptyState, OperationForm, LineRouteDialog, MoneyPipe, NumPipe, ArDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './routing-editor-page.html',
  styleUrl: './routing-editor-page.scss',
})
export class RoutingEditorPage {
  private readonly routing = inject(RoutingStore);
  private readonly production = inject(ProductionUseCase);
  private readonly projects = inject(ProjectStore);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  protected readonly bom = inject(BomStore);
  protected readonly workstations = inject(WorkstationStore);
  protected readonly departments = inject(DepartmentStore);
  protected readonly insights = inject(ProjectInsightsQuery);

  readonly nodeId = input.required<EntityId>();

  private readonly auth = inject(AuthorizationService);
  protected readonly canEdit = computed(() => this.auth.can('routing.edit'));
  /** Production (production.view) opens the route without projects.view or costing.view: no link to the component page, no costs. */
  protected readonly canOpenComponent = computed(() => this.auth.can('projects.view'));
  protected readonly seesCost = computed(() => this.auth.can('costing.view'));
  protected readonly unitLabels = UNIT_LABELS;
  protected readonly today = todayIso();
  protected readonly editingId = signal<EntityId | null>(null);
  protected readonly drawerOpen = signal(false);
  /** Part 21: building the route from a production line. */
  protected readonly lineDialogOpen = signal(false);

  protected readonly node = computed(() => this.bom.find(this.nodeId()));
  protected readonly project = computed(() => this.projects.find(this.node()?.projectId));
  protected readonly level = computed(() => this.bom.tree().level(this.nodeId()));
  protected readonly lot = computed(() => this.insights.lotSize(this.nodeId()));
  protected readonly editing = computed(() => this.routing.find(this.editingId()));

  // ---------- groups (spec 12, L10 to L13)

  /** The groups of this route with their operations by sequence. */
  protected readonly groups = computed(() =>
    this.routing.groupsOf(this.nodeId()).map((group) => ({
      group,
      operations: group.operationIds
        .map((id) => this.routing.find(id))
        .filter((op): op is RoutingOperation => !!op)
        .sort((a, b) => a.sequence - b.sequence),
    })),
  );
  protected readonly selected = signal<ReadonlySet<EntityId>>(new Set());
  protected readonly groupCost = signal<number | null>(null);
  protected readonly canGroupSelected = computed(() => this.selected().size >= 2);

  /** Only work done outside the factory, and not yet in a group, can be grouped. */
  protected canSelect(op: RoutingOperation): boolean {
    return this.canEdit() && op.location !== 'internal' && !op.groupId;
  }

  protected toggleSelected(id: EntityId, on: boolean): void {
    this.selected.update((set) => {
      const next = new Set(set);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  protected async groupSelected(): Promise<void> {
    const cost = this.groupCost();
    if (cost === null || cost < 0) {
      this.toast.warning('اكتب تكلفة المجموعة', 'تكلفة وحدة من العنصر، وتحلّ محل تكاليف العمليات');
      return;
    }
    try {
      await this.routing.groupOperations(this.nodeId(), [...this.selected()], cost);
      this.toast.success('جُمعت العمليات', 'أصبحت بتكلفة واحدة');
      this.selected.set(new Set());
      this.groupCost.set(null);
    } catch (error) {
      // The server says why: not consecutive, not the same party, inside the factory...
      this.toast.error('تعذّر جمع العمليات', error instanceof Error ? error.message : undefined);
    }
  }

  protected async changeGroupCost(group: OperationGroup, value: string): Promise<void> {
    const cost = Number(value);
    if (!(cost >= 0) || cost === group.unitCost) return;
    await this.routing.setGroupCost(group, cost).catch((error: Error) => this.toast.error('تعذّر تعديل التكلفة', error.message));
  }

  protected async dissolve(group: OperationGroup): Promise<void> {
    const accepted = await this.confirm.ask({
      title: 'فك مجموعة العمليات',
      message: 'ستُحسب كل عملية بتكلفتها المنفصلة من جديد.',
      confirmLabel: 'فك المجموعة',
    });
    if (accepted) await this.routing.dissolveGroup(group).catch((error: Error) => this.toast.error('تعذّر فك المجموعة', error.message));
  }

  protected readonly rows = computed(() =>
    this.routing.forNode(this.nodeId()).map((op) => ({
      op,
      workstation: this.workstations.find(op.workstationId),
      cost: this.insights.operations().get(op.id)?.unitCost ?? null,
      progress: this.insights.operations().get(op.id)?.progress ?? null,
      late: !op.completed && op.latestFinish < this.today,
    })),
  );

  protected readonly summary = computed(() => {
    const rows = this.rows();
    return {
      planned: rows.reduce((s, r) => s + r.op.plannedHours, 0),
      actual: rows.reduce((s, r) => s + r.op.actualHours, 0),
      // The server's figure for the saved route: unknown until it is read, never a partial sum.
      cost: this.insights.nodes().get(this.nodeId())?.operationCost ?? null,
      progress: this.insights.nodes().get(this.nodeId())?.progress ?? null,
      external: rows.filter((r) => r.op.location === 'external').length,
    };
  });

  constructor() {
    this.insights.watch(() => this.node()?.projectId);
    // The project by its id (for the lot size and name): the project list itself needs projects.view, which production may lack.
    effect(() => {
      const projectId = this.node()?.projectId;
      untracked(() => void this.projects.ensure(projectId));
    });
    // The component and its route may be outside what was read at start-up.
    effect(() => {
      const id = this.nodeId();
      untracked(() => {
        void this.bom.ensure(id);
        void this.routing.reloadNode(id).catch((error: Error) => this.toast.error('تعذّر تحميل المسار', error.message));
      });
    });
  }

  /** The operation form offers the outputs of the sub-components' operations as inputs. */
  private readonly childIds = computed(() => this.bom.tree().children(this.nodeId()).map((n) => n.id).join(','));
  private readonly loadChildRoutes = effect(() => {
    const ids = this.childIds();
    if (!ids) return;
    untracked(() => ids.split(',').forEach((id) => void this.routing.reloadNode(id).catch(() => undefined)));
  });

  protected edit(op: RoutingOperation): void {
    this.editingId.set(op.id);
    this.drawerOpen.set(true);
  }

  protected async add(): Promise<void> {
    const op = await this.routing.createBlank(this.nodeId()).catch((error: Error) => {
      this.toast.error('تعذّرت إضافة العملية', error.message);
      return null;
    });
    if (op) this.edit(op);
  }

  protected toggleCompleted(op: RoutingOperation, done: boolean): void {
    this.production.setCompleted(op.id, done);
    if (done && op.consumables.length && !op.consumablesPosted) {
      this.toast.info('تم خصم المواد المستهلكة من المستودع', op.name);
    }
  }

  protected async remove(op: RoutingOperation): Promise<void> {
    const accepted = await this.confirm.ask({
      title: 'حذف العملية',
      message: `حذف العملية ${op.sequence} — ${op.name}؟`,
      confirmLabel: 'حذف',
      danger: true,
    });
    if (!accepted) return;
    if (await this.routing.remove(op.id)) this.toast.info('تم حذف العملية');
  }
}
