import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { PagedQuery } from '@application/state/paged-query';
import { ProjectStore } from '@application/state/project.store';
import { PurchaseStore } from '@application/state/purchase.store';
import { CanDirective } from '@core/auth/can.directive';
import { ToastService } from '@core/feedback/toast.service';
import { PRIORITY_LABELS, PurchasePriority, Unit, UNIT_LABELS } from '@domain/models';
import { PurchaseListFilter, PurchaseRow, PurchaseSegment, PurchaseSummary } from '@domain/ports/purchase-list';
import { createPurchaseStages } from '@domain/rules';
import { ArDatePipe, MoneyPipe, NumPipe } from '@shared/pipes/format.pipes';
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
  imports: [ReactiveFormsModule, FormDraft, RouterLink, CanDirective, PageHeader, StatCard, Icon, Modal, EmptyState, ProgressBar, StageDots, MoneyPipe, NumPipe, ArDatePipe, Pager, SupplierPicker],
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
    this.creating.set(true);
  }

  protected async create(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { title, quantity, unit, priority } = this.form.getRawValue();
    const request = await this.purchases.create({ title, quantity, unit, priority }).catch((error: Error) => {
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
