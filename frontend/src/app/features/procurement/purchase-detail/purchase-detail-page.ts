import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal, effect, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthorizationService } from '@application/auth/authorization.service';
import { BomStore } from '@application/state/bom.store';
import { CustomFieldStore } from '@application/state/custom-field.store';
import { ProjectStore } from '@application/state/project.store';
import { AttachmentStore } from '@application/state/attachment.store';
import { PurchaseStore } from '@application/state/purchase.store';
import { SupplierStore } from '@application/state/supplier.store';
import { PurchaseWorkflowUseCase } from '@application/use-cases/purchase-workflow.use-case';
import { CanDirective } from '@core/auth/can.directive';
import { ConfirmService } from '@core/feedback/confirm.service';
import { ToastService } from '@core/feedback/toast.service';
import {
  Attachment,
  EntityId,
  missingRequiredFields,
  PRIORITY_LABELS,
  PurchasePriority,
  PurchaseStageKey,
  QualityResult,
  UNIT_LABELS,
} from '@domain/models';
import {
  awardedValue,
  canSkipStage,
  canToggleStage,
  currentStageIndex,
  etaDelayDays,
  PURCHASE_STAGES,
  purchaseProgress,
  purchaseStatusLabel,
  researchDays,
  todayIso,
} from '@domain/rules';
import { ArDatePipe, MoneyPipe, NumPipe, ArCountPipe } from '@shared/pipes/format.pipes';
import { CustomFieldChange, CustomFieldsForm } from '@shared/ui/custom-fields/custom-fields-form';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { AttachmentList } from '@shared/ui/file-drop/attachment-list';
import { FileDrop, RejectedFile } from '@shared/ui/file-drop/file-drop';
import { Icon } from '@shared/ui/icon/icon';
import { ProgressRing } from '@shared/ui/progress/progress';
import { AwardsPanel } from './awards-panel';
import { ContactsPanel } from './contacts-panel';
import { McdmPanel } from './mcdm-panel';
import { OptionsReport } from './options-report';
import { QuotesPanel } from './quotes-panel';

@Component({
  selector: 'app-purchase-detail-page',
  imports: [ArCountPipe, RouterLink, CanDirective, CustomFieldsForm, Icon, ProgressRing, FileDrop, AttachmentList, EmptyState, QuotesPanel, ContactsPanel, AwardsPanel, OptionsReport, McdmPanel, MoneyPipe, NumPipe, ArDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './purchase-detail-page.html',
  styleUrl: './purchase-detail-page.scss',
})
export class PurchaseDetailPage {
  private readonly router = inject(Router);
  private readonly purchases = inject(PurchaseStore);
  private readonly workflow = inject(PurchaseWorkflowUseCase);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly bom = inject(BomStore);
  private readonly projects = inject(ProjectStore);
  protected readonly suppliers = inject(SupplierStore);

  readonly requestId = input.required<EntityId>();

  protected readonly definitions = PURCHASE_STAGES;
  protected readonly priorityLabels = PRIORITY_LABELS;
  protected readonly priorities = Object.keys(PRIORITY_LABELS) as PurchasePriority[];
  protected readonly unitLabels = UNIT_LABELS;
  protected readonly today = todayIso();

  private readonly auth = inject(AuthorizationService);
  private readonly fieldDefinitions = inject(CustomFieldStore);
  protected readonly canManage = computed(() => this.auth.can('procurement.manage'));
  protected readonly customFields = computed(() => this.fieldDefinitions.activeFor('purchase'));
  protected readonly request = computed(() => this.purchases.find(this.requestId()));
  protected readonly missing = computed(() => missingRequiredFields(this.customFields(), this.request()?.customFields));
  protected readonly node = computed(() => this.bom.find(this.request()?.nodeId));
  protected readonly project = computed(() => this.projects.find(this.request()?.projectId));
  protected readonly supplier = computed(() => this.suppliers.find(this.request()?.supplierId));
  protected readonly currentIndex = computed(() => (this.request() ? currentStageIndex(this.request()!) : 0));
  protected readonly progress = computed(() => (this.request() ? purchaseProgress(this.request()!) : 0));
  protected readonly status = computed(() => (this.request() ? purchaseStatusLabel(this.request()!) : ''));
  protected readonly research = computed(() => (this.request() ? researchDays(this.request()!, this.today) : null));
  protected readonly decisionView = signal<'report' | 'matrix'>('report');
  /** What is being printed: one stage, or one offer of the options stage. Everything else is hidden from the printout. */
  protected readonly printing = signal<{ readonly stage: PurchaseStageKey; readonly quoteId: EntityId | null } | null>(null);
  protected readonly delay = computed(() => (this.request() ? etaDelayDays(this.request()!, this.today) : 0));

  /** The open stage follows the flow, but the user can expand any stage. */
  protected readonly openStage = linkedSignal<PurchaseStageKey | null>(
    () => PURCHASE_STAGES[Math.min(this.currentIndex(), PURCHASE_STAGES.length - 1)].key,
  );

  protected toggleOpen(key: PurchaseStageKey): void {
    this.openStage.update((current) => (current === key ? null : key));
  }

  protected guard(key: PurchaseStageKey) {
    return canToggleStage(this.request()!, key);
  }

  /** Prints one stage (or one offer) under the company header; the screen goes back to normal afterwards. */
  protected printStage(key: PurchaseStageKey, quoteId: EntityId | null = null): void {
    this.openStage.set(key);
    this.printing.set({ stage: key, quoteId });
    window.addEventListener('afterprint', () => this.printing.set(null), { once: true });
    setTimeout(() => window.print(), 80);
  }

  protected stageIndex(key: PurchaseStageKey): number {
    return this.definitions.findIndex((d) => d.key === key);
  }

  protected skipGuard(key: PurchaseStageKey) {
    return canSkipStage(this.request()!, key);
  }

  /** The chosen suppliers (more than one when the request is split). */
  protected readonly supplierNames = computed(() => {
    const names = [...new Set((this.request()?.awards ?? []).map((a) => this.suppliers.find(a.supplierId)?.name ?? '—'))];
    return names.length ? names.join('، ') : '—';
  });
  protected readonly awardedValue = computed(() => (this.request() ? awardedValue(this.request()!) : 0));

  private readonly nameSuppliers = effect(() => {
    const request = this.request();
    if (!request) return;
    const ids = [request.supplierId, ...request.contacts.map((c) => c.supplierId), ...request.quotes.map((q) => q.supplierId), ...request.awards.map((a) => a.supplierId)];
    untracked(() => void this.suppliers.ensureMany(ids));
  });

  /** The request's component and project, for their names. */
  private readonly nameComponent = effect(() => {
    const request = this.request();
    const nodeId = request?.nodeId;
    const projectId = request?.projectId;
    untracked(() => {
      if (this.auth.can('projects.view')) {
        void this.bom.ensure(nodeId);
        void this.projects.ensure(projectId);
      }
    });
  });

  private readonly fileRevision = inject(AttachmentStore).revision;
  private readonly loadFull = effect(() => {
    const id = this.requestId();
    this.fileRevision();
    untracked(() => void this.purchases.refresh(id));
  });

  protected toggleStage(key: PurchaseStageKey): void {
    const result = this.workflow.toggleStage(this.requestId(), key);
    if (!result.allowed) this.toast.warning('لا يمكن تحديث المرحلة', result.reason);
  }

  /** Completes the stage without its preconditions (spec 11, T7). */
  protected async skipStage(key: PurchaseStageKey): Promise<void> {
    const label = this.definitions.find((d) => d.key === key)?.label;
    const accepted = await this.confirm.ask({
      title: 'تخطي المرحلة',
      message: key === 'warehouseReceipt' ? 'سيُغلق الطلب دون إدخال أي كمية إلى المخزون.' : `ستُعتبر مرحلة «${label}» منجزة دون استيفاء شروطها.`,
      confirmLabel: 'تخطي',
    });
    if (!accepted) return;
    const result = this.workflow.toggleStage(this.requestId(), key, true);
    if (!result.allowed) this.toast.warning('لا يمكن تخطي المرحلة', result.reason);
  }

  protected setCustomField(change: CustomFieldChange): void {
    this.purchases.setCustomField(this.requestId(), change.fieldId, change.value);
  }

  protected setStageDate(key: PurchaseStageKey, date: string): void {
    this.purchases.updateStage(this.requestId(), key, { date: date || null });
  }

  protected setResearchStart(date: string): void {
    this.purchases.updateStage(this.requestId(), 'marketResearch', { startDate: date || null });
  }

  protected setStageNote(key: PurchaseStageKey, note: string): void {
    this.purchases.updateStage(this.requestId(), key, { note });
  }

  protected async addFiles(key: PurchaseStageKey, files: Attachment[]): Promise<void> {
    const count = await this.purchases.addStageAttachments(this.requestId(), key, files);
    if (count) this.toast.success(`تم رفع ${count} مستند`);
  }

  protected rejectFiles(files: RejectedFile[]): void {
    this.toast.warning('ملفات غير مقبولة', files.map((f) => f.name).join('، '));
  }

  protected removeFile(key: PurchaseStageKey, id: EntityId): void {
    this.purchases.removeStageAttachment(this.requestId(), key, id);
  }

  protected setPriority(value: string): void {
    this.purchases.update(this.requestId(), { priority: value as PurchasePriority });
  }

  /** The planned date of a request without awards; with awards each supplier has its own. */
  protected setEta(value: string): void {
    this.purchases.update(this.requestId(), { eta: value || null });
  }

  protected setQuality(result: QualityResult): void {
    this.workflow.recordQuality(this.requestId(), result);
    if (result === 'failed') this.toast.warning('نتيجة الجودة سلبية', 'سجّل الإجراءات الإضافية المطلوبة — لن يُسمح بالاستلام في المستودع');
  }

  protected setCorrectiveAction(text: string): void {
    this.purchases.setQuality(this.requestId(), this.request()?.qualityResult ?? null, text);
  }

  protected async remove(): Promise<void> {
    const accepted = await this.confirm.ask({
      title: 'حذف طلب الشراء',
      message: `سيتم حذف الطلب ${this.request()?.number} نهائياً.`,
      confirmLabel: 'حذف',
      danger: true,
    });
    if (!accepted) return;
    if (!(await this.purchases.remove(this.requestId()))) return;
    this.toast.info('تم حذف الطلب');
    void this.router.navigate(['/procurement/requests']);
  }
}
