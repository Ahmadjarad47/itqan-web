import { ChangeDetectionStrategy, Component, computed, inject, input, signal, effect, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthorizationService } from '@application/auth/authorization.service';
import { ProjectInsightsQuery } from '@application/queries/project-insights.query';
import { CustomFieldStore } from '@application/state/custom-field.store';
import { AttachmentStore } from '@application/state/attachment.store';
import { BomStore } from '@application/state/bom.store';
import { InventoryStore } from '@application/state/inventory.store';
import { ProjectStore } from '@application/state/project.store';
import { PurchaseStore } from '@application/state/purchase.store';
import { RoutingStore } from '@application/state/routing.store';
import { EmployeePicker } from '../shared/employee-picker';
import { WarehouseStore } from '@application/state/warehouse.store';
import { ProjectSetupUseCase } from '@application/use-cases/project-setup.use-case';
import { SourcingUseCase } from '@application/use-cases/sourcing.use-case';
import { CanDirective } from '@core/auth/can.directive';
import { ConfirmService } from '@core/feedback/confirm.service';
import { ToastService } from '@core/feedback/toast.service';
import {
  BomNode,
  Discipline,
  DISCIPLINES,
  DISCIPLINE_KEYS,
  EntityId,
  levelTitle,
  Material,
  missingRequiredFields,
  SourcingDecision,
  Unit,
  UNIT_LABELS,
} from '@domain/models';
import { purchaseProgress, purchaseStatusLabel } from '@domain/rules';
import { parseNumber } from '@shared/forms/parse-number';
import { MoneyPipe, NumPipe } from '@shared/pipes/format.pipes';
import { CustomFieldChange, CustomFieldsForm } from '@shared/ui/custom-fields/custom-fields-form';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { dataUrlToBlob, readImageAsDataUrl } from '@shared/ui/image-picker/read-image';
import { ProductVisual } from '@shared/ui/product-visual/product-visual';
import { ProgressBar, ProgressRing } from '@shared/ui/progress/progress';
import { AddComponentDialog } from '../shared/add-component-dialog';
import { DecisionBadge } from '../shared/decision-badge';
import { VersionsBadge } from '../shared/versions-badge';
import { FolderBrowser } from './files/folder-browser';
import { NodeVersionsCard } from './node-versions-card';

@Component({
  selector: 'app-item-detail-page',
  imports: [
    EmployeePicker,
    RouterLink,
    Icon,
    ProductVisual,
    ProgressRing,
    ProgressBar,
    DecisionBadge,
    VersionsBadge,
    NodeVersionsCard,
    FolderBrowser,
    EmptyState,
    AddComponentDialog,
    CustomFieldsForm,
    CanDirective,
    MoneyPipe,
    NumPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './item-detail-page.html',
  styleUrl: './item-detail-page.scss',
})
export class ItemDetailPage {
  private readonly router = inject(Router);
  private readonly projects = inject(ProjectStore);
  private readonly bom = inject(BomStore);
  private readonly purchases = inject(PurchaseStore);
  private readonly routing = inject(RoutingStore);
  private readonly sourcing = inject(SourcingUseCase);
  private readonly setup = inject(ProjectSetupUseCase);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly auth = inject(AuthorizationService);
  private readonly fieldDefinitions = inject(CustomFieldStore);
  protected readonly inventory = inject(InventoryStore);
  private readonly warehouses = inject(WarehouseStore);

  protected warehouseOf(material: Material): string {
    const names = [...new Set(material.locations.map((l) => this.warehouses.find(l.warehouseId)?.name).filter(Boolean))];
    return names.join('، ') || '—';
  }
  protected readonly insights = inject(ProjectInsightsQuery);

  readonly projectId = input.required<EntityId>();
  readonly nodeId = input.required<EntityId>();
  /** The folder of the component's files to open (query parameter `folder`, set when coming back from the file viewer). */
  readonly folder = input<string>();
  /** The component whose folder the file browser has open (query parameter `at`); this component when missing. */
  readonly at = input<string>();

  protected readonly unitLabels = UNIT_LABELS;
  protected readonly units = Object.keys(UNIT_LABELS) as Unit[];
  protected readonly disciplines = DISCIPLINE_KEYS.map((key) => ({ key, label: DISCIPLINES[key].label }));
  protected readonly adding = signal(false);
  protected readonly newMaterialId = signal('');
  protected readonly newMaterialQty = signal(1);

  protected readonly canEdit = computed(() => this.auth.can('bom.edit'));
  /** Opening a request is procurement's (or the warehouse's) call, as on the purchases page. */
  protected readonly canOpenPurchase = computed(() => this.auth.can('procurement.manage') || this.auth.can('inventory.manage'));
  protected readonly openingPurchase = signal(false);
  protected readonly canDecide = computed(() => this.auth.can('bom.decide'));
  protected readonly customFields = computed(() => this.fieldDefinitions.activeFor('bomNode'));
  /** Undefined when the component is not part of the project in the route. */
  protected readonly node = computed(() => {
    const node = this.bom.find(this.nodeId());
    return node?.projectId === this.projectId() ? node : undefined;
  });
  protected readonly missing = computed(() => missingRequiredFields(this.customFields(), this.node()?.customFields));
  protected readonly project = computed(() => this.projects.find(this.projectId()));
  protected readonly listLink = computed(() => (this.project()?.kind === 'production' ? '/production-projects' : '/projects'));
  protected readonly path = computed(() => this.bom.tree().path(this.nodeId()));
  protected readonly level = computed(() => Math.max(0, this.path().length - 1));
  protected readonly levelTitle = computed(() => levelTitle(this.level()));
  protected readonly children = computed(() => this.bom.tree().children(this.nodeId()));
  protected readonly cost = computed(() => this.insights.nodes().get(this.nodeId()));
  protected readonly progress = computed(() => this.cost()?.progress ?? null);
  protected readonly lotSize = computed(() => this.insights.lotSize(this.nodeId()));
  protected readonly operations = computed(() => this.routing.forNode(this.nodeId()));
  protected readonly purchase = computed(() => this.purchases.byNode().get(this.nodeId()));
  protected readonly purchaseStatus = computed(() => {
    const request = this.purchase();
    return request ? { label: purchaseStatusLabel(request), progress: purchaseProgress(request) } : null;
  });

  protected readonly assignedMaterials = computed(() =>
    (this.node()?.materials ?? []).map((item) => {
      const material = this.inventory.find(item.materialId);
      return { item, material, total: material ? item.quantity * material.unitCost : null };
    }),
  );

  protected readonly availableMaterials = computed(() => {
    const assigned = new Set(this.node()?.materials.map((m) => m.materialId));
    return this.inventory.all().filter((m) => m.kind !== 'purchased' && !assigned.has(m.id));
  });

  private readonly fileRevision = inject(AttachmentStore).revision;
  private readonly loadFull = effect(() => {
    const id = this.nodeId();
    this.fileRevision();
    untracked(() => void this.bom.refresh(id));
  });

  /** The component's route, purchase request and material cards may be outside what was read at start-up. */
  private readonly loadRelated = effect(() => {
    const id = this.nodeId();
    const materials = this.node()?.materials.map((m) => m.materialId) ?? [];
    untracked(() => {
      if (this.auth.can('production.view')) void this.routing.reloadNode(id).catch(() => undefined);
      if (this.auth.can('procurement.view')) void this.purchases.loadForNode(id).catch(() => undefined);
      for (const material of materials) void this.inventory.ensure(material);
    });
  });

  constructor() {
    this.insights.watch(() => this.projectId());
  }

  protected update(changes: Partial<Omit<BomNode, 'id' | 'projectId' | 'parentId'>>): void {
    this.bom.update(this.nodeId(), changes);
  }

  protected setQuantity(input: HTMLInputElement): void {
    const quantity = parseNumber(input.value, { positive: true });
    if (quantity !== null) this.update({ quantity });
    input.value = String(this.node()?.quantity ?? '');
  }

  /** An emptied field clears the price; an invalid number keeps the stored one. */
  protected setPurchasePrice(input: HTMLInputElement): void {
    const price = parseNumber(input.value);
    if (price !== null || input.value === '') this.update({ purchaseUnitPrice: price });
    input.value = String(this.node()?.purchaseUnitPrice ?? '');
  }

  /**
   * A bought component without a request (a production copy starts without its template's requests, spec 19 T5): opens one for the
   * whole lot, as «طلب شراء جديد» does for a component, then goes to it.
   */
  protected async openPurchase(): Promise<void> {
    const node = this.node();
    if (!node || this.openingPurchase()) return;
    this.openingPurchase.set(true);
    const request = await this.purchases
      .create({ title: node.name, quantity: this.lotSize(), unit: node.unit, priority: 'normal', nodeId: node.id, note: '' })
      .catch((error: Error) => {
        this.toast.error('تعذّر فتح طلب الشراء', error.message);
        return null;
      })
      .finally(() => this.openingPurchase.set(false));
    if (!request) return;
    this.toast.success('تم فتح طلب الشراء', request.number);
    void this.router.navigate(['/procurement/requests', request.id]);
  }

  protected setCustomField(change: CustomFieldChange): void {
    this.bom.setCustomField(this.nodeId(), change.fieldId, change.value);
  }

  protected updateCode(code: string): void {
    const trimmed = code.trim();
    if (!trimmed) return;
    if (this.bom.all().some((n) => n.code === trimmed && n.id !== this.nodeId())) {
      this.toast.error('رمز الجزء مستخدم مسبقاً', 'يجب أن يكون معرف الجزء فريداً');
      return;
    }
    this.update({ code: trimmed });
  }

  protected updateDiscipline(value: string): void {
    this.update({ discipline: value as Discipline });
  }

  protected updateUnit(value: string): void {
    this.update({ unit: value as Unit });
  }

  protected async onImage(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const preview = await readImageAsDataUrl(file);
    this.bom.setImage(this.nodeId(), await dataUrlToBlob(preview), preview);
    this.toast.success('تم تحديث صورة المكون');
  }

  protected async removeImage(): Promise<void> {
    if (!(await this.confirm.ask({ title: 'حذف الصورة', message: 'سيتم حذف صورة المكون.', confirmLabel: 'حذف', danger: true }))) return;
    this.bom.removeImage(this.nodeId());
    this.toast.info('تم حذف صورة المكون');
  }

  protected addMaterial(): void {
    const materialId = this.newMaterialId();
    const quantity = this.newMaterialQty();
    if (!materialId || quantity <= 0) return;
    this.bom.setMaterials(this.nodeId(), [...(this.node()?.materials ?? []), { materialId, quantity }]);
    this.newMaterialId.set('');
    this.newMaterialQty.set(1);
  }

  protected setMaterialQty(materialId: EntityId, quantity: number): void {
    this.bom.setMaterials(
      this.nodeId(),
      (this.node()?.materials ?? []).map((m) => (m.materialId === materialId ? { ...m, quantity: Math.max(0, quantity) } : m)),
    );
  }

  protected async removeMaterial(materialId: EntityId): Promise<void> {
    if (!(await this.confirm.ask({ title: 'إزالة المادة', message: 'ستتم إزالة المادة من المكون.', confirmLabel: 'حذف', danger: true }))) return;
    this.bom.setMaterials(this.nodeId(), (this.node()?.materials ?? []).filter((m) => m.materialId !== materialId));
  }

  protected async decide(decision: SourcingDecision): Promise<void> {
    if (this.node()?.decision === decision) return;
    const outcome = await this.sourcing.decide(this.nodeId(), decision);
    if (decision === 'buy') {
      this.toast.success(
        'تم تحويل المكون إلى حوض الشراء',
        outcome.createdPurchase ? `أُنشئ طلب الشراء ${outcome.createdPurchase.number}` : 'طلب الشراء القائم ما زال فعالاً',
      );
    } else {
      this.toast.success('تم تحويل المكون إلى حوض الإنتاج', 'يمكنك الآن إعداد جدول مسار الإنتاج (Routing)');
      if (outcome.keptPurchase) this.toast.warning('طلب شراء قيد التنفيذ', `الطلب ${outcome.keptPurchase.number} بدأ مراحله ولم يُحذف`);
    }
  }

  protected async remove(): Promise<void> {
    const node = this.node();
    if (!node || !node.parentId) return;
    const descendants = this.bom.tree().descendants(node.id).length;
    const accepted = await this.confirm.ask({
      title: 'حذف المكون',
      message: descendants
        ? `سيتم حذف «${node.name}» مع ${descendants} مكون فرعي ومساراتها ومهامها.`
        : `سيتم حذف «${node.name}» ومساره ومهامه.`,
      confirmLabel: 'حذف نهائي',
      danger: true,
    });
    if (!accepted) return;
    const parentId = node.parentId;
    if (!(await this.setup.removeComponent(node))) return;
    this.toast.info('تم حذف المكون');
    void this.router.navigate(['/projects', this.projectId()], {
      queryParams: parentId === this.project()?.rootNodeId ? {} : { node: parentId },
    });
  }

  protected backToTree(): void {
    const node = this.node();
    const target = node && this.children().length ? node.id : node?.parentId;
    void this.router.navigate(['/projects', this.projectId()], {
      queryParams: !target || target === this.project()?.rootNodeId ? {} : { node: target },
    });
  }
}
