import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CustomFieldStore } from '@application/state/custom-field.store';
import { PagedQuery } from '@application/state/paged-query';
import { PurchaseStore } from '@application/state/purchase.store';
import { SupplierStore } from '@application/state/supplier.store';
import { ConfirmService } from '@core/feedback/confirm.service';
import { CanDirective } from '@core/auth/can.directive';
import { ToastService } from '@core/feedback/toast.service';
import { CustomFieldChange, CustomFieldsForm } from '@shared/ui/custom-fields/custom-fields-form';
import {
  CustomFieldDefinition,
  CustomFieldValue,
  CustomFieldValues,
  EntityId,
  formatCustomValue,
  missingRequiredFields,
  Supplier,
  SUPPLIER_CATEGORIES,
} from '@domain/models';
import { PurchaseRow } from '@domain/ports/purchase-list';
import { SupplierFilter } from '@domain/ports/supplier-list';
import { PURCHASE_STAGES } from '@domain/rules';
import { Avatar } from '@shared/ui/avatar/avatar';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { Pager } from '@shared/ui/pager/pager';
import { ArCountPipe } from '@shared/pipes/format.pipes';
import { FormDraft } from '@shared/ui/form-draft/form-draft';

const DELIVERED_STAGE = PURCHASE_STAGES.findIndex((stage) => stage.key === 'delivered');

@Component({
  selector: 'app-suppliers-page',
  imports: [ArCountPipe, ReactiveFormsModule, FormDraft, RouterLink, CanDirective, CustomFieldsForm, PageHeader, Icon, Modal, Avatar, EmptyState, Pager],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './suppliers-page.html',
  styleUrl: './suppliers-page.scss',
})
export class SuppliersPage {
  private readonly store = inject(SupplierStore);
  private readonly purchases = inject(PurchaseStore);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly fb = inject(NonNullableFormBuilder);

  private readonly fieldDefinitions = inject(CustomFieldStore);
  protected readonly columns = computed(() => this.fieldDefinitions.listColumns('supplier'));
  protected readonly formFields = computed(() => this.fieldDefinitions.activeFor('supplier'));
  protected readonly customValues = signal<CustomFieldValues>({});
  protected readonly categories = SUPPLIER_CATEGORIES;
  protected readonly stars = [1, 2, 3, 4, 5];
  protected readonly editingId = signal<EntityId | null>(null);
  protected readonly dialogOpen = signal(false);
  protected readonly expandedId = signal<EntityId | null>(null);

  /** One page of suppliers by name, as the server searches them. */
  protected readonly list = new PagedQuery<SupplierFilter, Supplier>({ q: '', category: '' }, 50, async (filter, page, size) => {
    const result = await this.store.search(filter, page, size);
    this.awarded.update((known) => new Map([...known, ...result.awarded]));
    return result;
  });
  /** How many requests each listed supplier was chosen for. */
  private readonly awarded = signal<ReadonlyMap<EntityId, number>>(new Map());

  protected readonly rows = computed(() =>
    // The held copy carries an edit made here before the page is read again.
    this.list.items().map((listed) => ({ supplier: this.store.find(listed.id) ?? listed, awarded: this.awarded().get(listed.id) ?? 0 })),
  );

  /** Supply history of the opened supplier: which component of which project it has been awarded, newest first. */
  protected readonly history = signal<{ supplierId: EntityId; items: readonly PurchaseRow[]; total: number } | undefined>(undefined);

  constructor() {
    let first = true;
    effect((onCleanup) => {
      this.store.revision();
      this.purchases.revision();
      const timer = setTimeout(() => untracked(() => void this.list.reload()), first ? 0 : 1000);
      first = false;
      onCleanup(() => clearTimeout(timer));
    });
    effect(() => {
      const id = this.expandedId();
      this.purchases.revision();
      untracked(() => void this.readHistory(id));
    });
    inject(DestroyRef).onDestroy(() => this.list.destroy());
  }

  private async readHistory(supplierId: EntityId | null): Promise<void> {
    if (!supplierId) return;
    try {
      const page = await this.purchases.search({ segment: 'all', q: '', projectId: '', involving: '', awardedTo: supplierId }, 1, 200);
      if (this.expandedId() === supplierId) this.history.set({ supplierId, items: page.items, total: page.total });
    } catch {
      this.toast.error('تعذّر تحميل التوريدات السابقة', 'أغلق السطر وافتحه من جديد.');
    }
  }

  protected delivered(request: PurchaseRow): boolean {
    return request.stagesDone[DELIVERED_STAGE] ?? false;
  }

  protected readonly form = this.fb.group({
    name: ['', Validators.required],
    category: [SUPPLIER_CATEGORIES[0] as string, Validators.required],
    rating: [3],
    contactPerson: [''],
    phone: [''],
    email: ['', Validators.email],
    city: [''],
  });

  protected openCreate(): void {
    this.editingId.set(null);
    this.form.reset();
    this.customValues.set({});
    this.dialogOpen.set(true);
  }

  protected openEdit(supplier: Supplier): void {
    this.editingId.set(supplier.id);
    const { id: _id, version: _version, customFields, ...values } = supplier;
    this.form.setValue(values);
    this.customValues.set(customFields ?? {});
    this.dialogOpen.set(true);
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const missing = missingRequiredFields(this.formFields(), this.customValues());
    if (missing.length) {
      this.toast.warning('حقول مخصصة إلزامية', missing.join('، '));
      return;
    }
    const { customFields, ...value } = { ...this.form.getRawValue(), customFields: this.customValues() };
    const id = this.editingId();
    if (id) {
      this.store.update(id, value);
      this.store.saveCustomFields(id, customFields);
      this.toast.success('تم تحديث بيانات المورد');
    } else {
      const created = await this.store.create(value).catch((error: Error) => {
      this.toast.error('تعذّرت إضافة المورد', error.message);
      return null;
    });
      if (!created) return;
      this.store.saveCustomFields(created.id, customFields);
      this.toast.success('تمت إضافة المورد', value.name);
    }
    this.dialogOpen.set(false);
  }

  protected async remove(supplier: Supplier): Promise<void> {
    const accepted = await this.confirm.ask({
      title: 'حذف المورد',
      message: `هل تريد حذف «${supplier.name}» من قائمة الموردين؟`,
      confirmLabel: 'حذف',
      danger: true,
    });
    if (!accepted) return;
    if (!(await this.store.remove(supplier.id))) return;
    this.toast.info('تم حذف المورد');
  }

  protected setCustomValue(change: CustomFieldChange): void {
    this.customValues.update((values) => ({ ...values, [change.fieldId]: change.value }));
  }

  protected format(field: CustomFieldDefinition, value: CustomFieldValue | undefined): string {
    return formatCustomValue(field, value);
  }

  protected toggle(id: EntityId): void {
    this.expandedId.update((current) => (current === id ? null : id));
  }
}
