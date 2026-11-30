import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DepartmentStore } from '@application/state/organization.store';
import { ProductionReportsStore } from '@application/state/production-reports.store';
import { WorkstationStore } from '@application/state/routing.store';
import { CanDirective } from '@core/auth/can.directive';
import { ConfirmService } from '@core/feedback/confirm.service';
import { ToastService } from '@core/feedback/toast.service';
import { EntityId, Workstation } from '@domain/models';
import { MoneyPipe, NumPipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { FormDraft } from '@shared/ui/form-draft/form-draft';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { Pager } from '@shared/ui/pager/pager';

/** Workstations and machines of the factory floor: the places routing operations are planned on. */
@Component({
  selector: 'app-workstations-page',
  imports: [ReactiveFormsModule, FormDraft, CanDirective, PageHeader, Icon, Modal, EmptyState, MoneyPipe, NumPipe, Pager],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './workstations-page.html',
})
export class WorkstationsPage {
  private readonly store = inject(WorkstationStore);
  private readonly reports = inject(ProductionReportsStore);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly departments = inject(DepartmentStore);

  protected readonly editingId = signal<EntityId | null>(null);
  protected readonly dialogOpen = signal(false);
  protected readonly saving = signal(false);

  /** The server counts the operations on every workstation. */
  private readonly operationCounts = signal<ReadonlyMap<EntityId, number> | undefined>(undefined);

  protected readonly pageSize = 10;
  private readonly wantedPage = signal(1);
  protected readonly total = computed(() => this.store.all().length);
  protected readonly page = computed(() => Math.min(this.wantedPage(), Math.max(1, Math.ceil(this.total() / this.pageSize))));

  protected readonly rows = computed(() =>
    this.store
      .sorted()
      .slice((this.page() - 1) * this.pageSize, this.page() * this.pageSize)
      .map((workstation) => ({
        workstation,
        department: this.departments.find(workstation.departmentId),
        operations: this.operationCounts()?.get(workstation.id),
      })),
  );

  constructor() {
    effect(() => {
      this.reports.revision();
      this.store.all();
      untracked(() =>
        void this.store.operationCounts().then(
          (counts) => this.operationCounts.set(counts),
          () => undefined, // the column shows a dash
        ),
      );
    });
  }

  protected goTo(page: number): void {
    this.wantedPage.set(page);
  }

  protected readonly form = this.fb.group({
    code: ['', [Validators.required, Validators.maxLength(40)]],
    name: ['', [Validators.required, Validators.maxLength(120)]],
    hourlyRate: [0, [Validators.required, Validators.min(0)]],
    departmentId: ['', Validators.required],
  });

  protected openCreate(): void {
    this.editingId.set(null);
    this.form.reset({ code: '', name: '', hourlyRate: 0, departmentId: this.departments.all()[0]?.id ?? '' });
    this.dialogOpen.set(true);
  }

  protected openEdit(workstation: Workstation): void {
    this.editingId.set(workstation.id);
    this.form.reset({ code: workstation.code, name: workstation.name, hourlyRate: workstation.hourlyRate, departmentId: workstation.departmentId });
    this.dialogOpen.set(true);
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const raw = this.form.getRawValue();
    const value = { code: raw.code.trim(), name: raw.name.trim(), hourlyRate: Math.max(0, raw.hourlyRate || 0), departmentId: raw.departmentId };
    const id = this.editingId();
    if (id) {
      this.store.update(id, value);
      this.toast.success('تم تحديث محطة العمل');
      this.dialogOpen.set(false);
      return;
    }
    this.saving.set(true);
    try {
      await this.store.create(value);
      this.toast.success('تمت إضافة محطة العمل', value.name);
      this.dialogOpen.set(false);
    } catch (error) {
      this.toast.error('تعذّرت إضافة محطة العمل', error instanceof Error ? error.message : undefined);
    } finally {
      this.saving.set(false);
    }
  }

  protected async remove(workstation: Workstation): Promise<void> {
    const accepted = await this.confirm.ask({
      title: 'حذف محطة العمل',
      message: `هل تريد حذف «${workstation.code} — ${workstation.name}»؟ لا تُحذف محطة تستخدمها عمليات.`,
      confirmLabel: 'حذف',
      danger: true,
    });
    // A refusal from the server is shown by the store with the server's own message.
    if (accepted && (await this.store.remove(workstation.id))) this.toast.info('تم حذف محطة العمل');
  }
}
