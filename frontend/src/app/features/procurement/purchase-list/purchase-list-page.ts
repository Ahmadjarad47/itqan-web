import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { PagedQuery } from '@application/state/paged-query';
import { ProjectStore } from '@application/state/project.store';
import { PurchaseStore } from '@application/state/purchase.store';
import { CanDirective } from '@core/auth/can.directive';
import { ToastService } from '@core/feedback/toast.service';
import { PRIORITY_LABELS, PurchasePriority, Unit, UNIT_LABELS } from '@domain/models';
import { PurchasableComponent } from '@domain/ports/repositories';
import { PurchaseListFilter, PurchaseRow, PurchaseSegment, PurchaseSummary } from '@domain/ports/purchase-list';
import { createPurchaseStages } from '@domain/rules';
import { ArDatePipe, MoneyPipe, NumPipe, ArCountPipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { Pager } from '@shared/ui/pager/pager';
import { ProgressBar } from '@shared/ui/progress/progress';
import { StatCard } from '@shared/ui/stat-card/stat-card';
import { StageDots } from '../shared/stage-dots';
import { SupplierPicker } from '../shared/supplier-picker';

const SEGMENTS: { key: PurchaseSegment; label: string; figure: keyof PurchaseSummary }[] = [
  { key: 'all', label: 'الكل', figure: 'all' },
  { key: 'quotes', label: 'بانتظار عروض الأسعار', figure: 'awaitingQuotes' },
  { key: 'incoming', label: 'المنتجات الواردة', figure: 'incoming' },
  { key: 'delayed', label: 'متأخرة', figure: 'late' },
  { key: 'completed', label: 'مستلمة', figure: 'completed' },
  { key: 'standalone', label: 'شراء مستقل', figure: 'withoutProject' },
];
import { FormDraft } from '@shared/ui/form-draft/form-draft';

@Component({
  selector: 'app-purchase-list-page',
  imports: [ArCountPipe, ReactiveFormsModule, FormDraft, RouterLink, CanDirective, PageHeader, StatCard, Icon, Modal, EmptyState, ProgressBar, StageDots, MoneyPipe, NumPipe, ArDatePipe, Pager, SupplierPicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './purchase-list-page.html',
  styleUrl: './purchase-list-page.scss',
})
export class PurchaseListPage {
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly purchases = inject(PurchaseStore);
  protected readonly projects = inject(ProjectStore);

  protected readonly segments = SEGMENTS;
  protected readonly priorityLabels = PRIORITY_LABELS;
  protected readonly unitLabels = UNIT_LABELS;
  protected readonly units = Object.keys(UNIT_LABELS) as Unit[];
  protected readonly priorities = Object.keys(PRIORITY_LABELS) as PurchasePriority[];
  protected readonly creating = signal(false);
  /** A request for a component decided «buy» in a project (its data comes from the tree), or a standalone one. */
  protected readonly mode = signal<'project' | 'standalone'>('project');
  protected readonly newProjectId = signal('');
  protected readonly newNodeId = signal('');
  protected readonly newNote = signal('');
  protected readonly components = signal<PurchasableComponent[]>([]);
  protected readonly newPriority = signal<PurchasePriority>('normal');

  /** One page of requests as the server filters them: every request is searched, not only the shown ones. */
  protected readonly list = new PagedQuery<PurchaseListFilter, PurchaseRow>(
    { segment: 'all', q: '', projectId: '', involving: '', awardedTo: '' },
    50,
    (filter, page, size) => this.purchases.search(filter, page, size),
  );
  /** Figures over every request, from the server. */
  protected readonly summary = signal<PurchaseSummary | undefined>(undefined);

  protected readonly rows = computed(() =>
    this.list.items().map((request) => ({
      request,
      flow: { stages: createPurchaseStages().map((stage, i) => ({ ...stage, done: request.stagesDone[i] ?? false })), qualityResult: request.qualityResult },
    })),
  );

  constructor() {
    let first = true;
    // Whenever the requests change (here or by someone else) the shown page and the figures are read again, at most once a second.
    effect((onCleanup) => {
      this.purchases.revision();
      const timer = setTimeout(() => untracked(() => this.refresh()), first ? 0 : 1000);
      first = false;
      onCleanup(() => clearTimeout(timer));
    });
    inject(DestroyRef).onDestroy(() => this.list.destroy());
  }

  private refresh(): void {
    void this.list.reload();
    this.purchases
      .summary()
      .then((summary) => this.summary.set(summary))
      .catch(() => this.summary.set(undefined));
  }

  protected readonly form = this.fb.group({
    title: ['', Validators.required],
    quantity: [1, [Validators.required, Validators.min(0.01)]],
    unit: ['pcs' as Unit],
    priority: ['normal' as PurchasePriority],
  });

  protected openCreate(): void {
    this.form.reset();
    this.newProjectId.set('');
    this.newNodeId.set('');
    this.newNote.set('');
    this.newPriority.set('normal');
    this.components.set([]);
    this.creating.set(true);
  }

  protected async pickProject(projectId: string): Promise<void> {
    this.newProjectId.set(projectId);
    this.newNodeId.set('');
    this.components.set([]);
    if (!projectId) return;
    const list = await this.purchases.purchasableComponents(projectId).catch(() => []);
    if (this.newProjectId() === projectId) this.components.set(list);
  }

  protected componentLabel(c: PurchasableComponent): string {
    return `${c.code} — ${c.name} (${c.lotSize} ${UNIT_LABELS[c.unit]})${c.requestId ? ' · له طلب' : ''}`;
  }

  /** The request a component already has is opened instead of making a second one. */
  protected async createForComponent(): Promise<void> {
    const component = this.components().find((c) => c.nodeId === this.newNodeId());
    if (!component) {
      this.toast.warning('اختر العنصر المراد شراؤه');
      return;
    }
    if (component.requestId) {
      this.creating.set(false);
      void this.router.navigate(['/procurement/requests', component.requestId]);
      return;
    }
    const request = await this.purchases
      .create({ title: component.name, quantity: component.lotSize, unit: component.unit, priority: this.newPriority(), nodeId: component.nodeId, note: this.newNote().trim() })
      .catch((error: Error) => {
        this.toast.error('تعذّر فتح طلب الشراء', error.message);
        return null;
      });
    if (!request) return;
    this.creating.set(false);
    this.toast.success('تم فتح طلب الشراء', request.number);
    void this.router.navigate(['/procurement/requests', request.id]);
  }

  protected async create(): Promise<void> {
    if (this.mode() === 'project') {
      await this.createForComponent();
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { title, quantity, unit, priority } = this.form.getRawValue();
    const request = await this.purchases.create({ title, quantity, unit, priority, note: this.newNote().trim() }).catch((error: Error) => {
      this.toast.error('تعذّر فتح سجل الشراء', error.message);
      return null;
    });
    if (!request) return;
    this.creating.set(false);
    this.toast.success('تم فتح سجل شراء مستقل', request.number);
    void this.router.navigate(['/procurement/requests', request.id]);
  }

  protected open(id: string): void {
    void this.router.navigate(['/procurement/requests', id]);
  }
}
