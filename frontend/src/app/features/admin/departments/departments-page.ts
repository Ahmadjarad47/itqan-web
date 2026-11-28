import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DepartmentStore, EmployeeStore } from '@application/state/organization.store';
import { ConfirmService } from '@core/feedback/confirm.service';
import { ToastService } from '@core/feedback/toast.service';
import { Department, EntityId } from '@domain/models';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { FormDraft } from '@shared/ui/form-draft/form-draft';
import { Icon } from '@shared/ui/icon/icon';
import { ICONS } from '@shared/ui/icon/icons';
import { Modal } from '@shared/ui/modal/modal';
import { PageHeader } from '@shared/ui/page-header/page-header';

/** Departments: the units that employees, workstations, operations and tasks belong to. */
@Component({
  selector: 'app-departments-page',
  imports: [ReactiveFormsModule, FormDraft, PageHeader, Icon, Modal, EmptyState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './departments-page.html',
  styleUrl: './departments-page.scss',
})
export class DepartmentsPage {
  private readonly departments = inject(DepartmentStore);
  private readonly employees = inject(EmployeeStore);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly iconNames = Object.keys(ICONS);
  protected readonly editingId = signal<EntityId | null>(null);
  protected readonly dialogOpen = signal(false);
  protected readonly saving = signal(false);

  protected readonly rows = computed(() => {
    const counts = new Map<EntityId, number>();
    for (const employee of this.employees.all()) counts.set(employee.departmentId, (counts.get(employee.departmentId) ?? 0) + 1);
    return [...this.departments.all()]
      .sort((a, b) => a.name.localeCompare(b.name, 'ar'))
      .map((department) => ({ department, employees: counts.get(department.id) ?? 0 }));
  });

  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(120)]],
    icon: ['users', Validators.required],
  });

  protected openCreate(): void {
    this.editingId.set(null);
    this.form.reset({ name: '', icon: 'users' });
    this.dialogOpen.set(true);
  }

  protected openEdit(department: Department): void {
    this.editingId.set(department.id);
    this.form.reset({ name: department.name, icon: department.icon });
    this.dialogOpen.set(true);
  }

  protected pickIcon(icon: string): void {
    this.form.controls.icon.setValue(icon);
    this.form.markAsDirty();
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const value = { name: this.form.controls.name.value.trim(), icon: this.form.controls.icon.value };
    const id = this.editingId();
    if (id) {
      this.departments.update(id, value);
      this.toast.success('تم تحديث القسم');
      this.dialogOpen.set(false);
      return;
    }
    this.saving.set(true);
    try {
      await this.departments.create(value);
      this.toast.success('تمت إضافة القسم', value.name);
      this.dialogOpen.set(false);
    } catch (error) {
      this.toast.error('تعذّرت إضافة القسم', error instanceof Error ? error.message : undefined);
    } finally {
      this.saving.set(false);
    }
  }

  protected async remove(department: Department): Promise<void> {
    const accepted = await this.confirm.ask({
      title: 'حذف القسم',
      message: `هل تريد حذف قسم «${department.name}»؟ لا يُحذف قسم فيه موظفون أو محطات عمل أو عمليات أو مهام.`,
      confirmLabel: 'حذف',
      danger: true,
    });
    // A refusal from the server is shown by the store with the server's own message.
    if (accepted && (await this.departments.remove(department.id))) this.toast.info('تم حذف القسم');
  }
}
