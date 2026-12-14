import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DepartmentStore } from '@application/state/organization.store';
import { ProductionReportsStore } from '@application/state/production-reports.store';
import { LineStore, StationOperationStore, WorkstationStore } from '@application/state/routing.store';
import { CanDirective } from '@core/auth/can.directive';
import { ConfirmService } from '@core/feedback/confirm.service';
import { ToastService } from '@core/feedback/toast.service';
import { EntityId, ProductionLine, Workstation } from '@domain/models';
import { todayIso } from '@domain/rules';
import { ArDatePipe, MoneyPipe, NumPipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { FormDraft } from '@shared/ui/form-draft/form-draft';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { Pager } from '@shared/ui/pager/pager';
import { StationOperationsTab } from './station-operations-tab';

/**
 * Workstations and machines of the factory floor, under the production lines the user sets up (spec 12). A station's hourly price is
 * a history: a new price applies from a date, and operations keep the price they were saved with.
 */
@Component({
  selector: 'app-workstations-page',
  imports: [ReactiveFormsModule, FormDraft, CanDirective, PageHeader, Icon, Modal, EmptyState, MoneyPipe, NumPipe, ArDatePipe, Pager, StationOperationsTab],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './workstations-page.html',
})
export class WorkstationsPage {
  private readonly store = inject(WorkstationStore);
  private readonly lineStore = inject(LineStore);
  private readonly reports = inject(ProductionReportsStore);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly departments = inject(DepartmentStore);
  private readonly stationOperations = inject(StationOperationStore);

  /** Part 21: the stations, or the operations usually done on them (their own table). */
  protected readonly tab = signal<'stations' | 'operations'>('stations');
  /** The station the operations tab is narrowed to ('' = all). */
  protected readonly opsStation = signal('');

  protected showOperations(stationId: EntityId | ''): void {
    this.opsStation.set(stationId);
    this.tab.set('operations');
  }

  protected readonly editingId = signal<EntityId | null>(null);
  protected readonly dialogOpen = signal(false);
  protected readonly saving = signal(false);

  /** The server counts the operations on every workstation. */
  private readonly operationCounts = signal<ReadonlyMap<EntityId, number> | undefined>(undefined);

  protected readonly lines = this.lineStore.sorted;
  /** The line the table is narrowed to: '' for all, 'none' for stations under no line. */
  protected readonly lineFilter = signal<string>('');

  protected readonly pageSize = 10;
  private readonly wantedPage = signal(1);

  private readonly filtered = computed(() => {
    const filter = this.lineFilter();
    return this.store.sorted().filter((w) => (filter === '' ? true : filter === 'none' ? w.lineId === null : w.lineId === filter));
  });
  protected readonly total = computed(() => this.filtered().length);
  protected readonly page = computed(() => Math.min(this.wantedPage(), Math.max(1, Math.ceil(this.total() / this.pageSize))));

  protected readonly rows = computed(() =>
    this.filtered()
      .slice((this.page() - 1) * this.pageSize, this.page() * this.pageSize)
      .map((workstation) => ({
        workstation,
        department: this.departments.find(workstation.departmentId),
        line: this.lineStore.find(workstation.lineId),
        operations: this.operationCounts()?.get(workstation.id),
        stationOperations: this.stationOperations.countByStation().get(workstation.id) ?? 0,
      })),
  );

  constructor() {
    // The count of each station's operations comes from their table.
    void this.stationOperations.load().catch(() => undefined);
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

  protected setLineFilter(value: string): void {
    this.lineFilter.set(value);
    this.wantedPage.set(1);
  }

  // ---------- a station

  protected readonly form = this.fb.group({
    code: ['', [Validators.required, Validators.maxLength(30)]],
    name: ['', [Validators.required, Validators.maxLength(150)]],
    hourlyRate: [0, [Validators.required, Validators.min(0)]],
    lineId: [''],
  });

  // ---------- copying operations from other stations (part 21, S12), so they need not be typed again

  /** The station line chosen in the form: the copy list starts with that line's stations. */
  private readonly formLine = toSignal(this.form.controls.lineId.valueChanges, { initialValue: this.form.controls.lineId.value });
  /** Where the offered operations come from: the chosen line's stations, every station, or one station. */
  protected readonly copySource = signal<string>('line');
  /** Ticked operation ids; they stay ticked when the source changes, so operations of several stations can be picked. */
  protected readonly copyTicked = signal<ReadonlySet<EntityId>>(new Set());
  /** Stations that have operations to copy, without the one being edited. */
  protected readonly copySources = computed(() =>
    this.store.sorted().filter((w) => w.id !== this.editingId() && (this.stationOperations.countByStation().get(w.id) ?? 0) > 0),
  );
  /** The offered operations, grouped by station. */
  protected readonly copyGroups = computed(() => {
    const source = this.copySource();
    const line = this.formLine();
    const operations = this.stationOperations.sorted();
    return this.copySources()
      .filter((w) => (source === 'line' ? !!line && w.lineId === line : source === 'all' || w.id === source))
      .map((station) => ({ station, operations: operations.filter((o) => o.workstationId === station.id) }));
  });

  protected pickCopySource(source: string): void {
    this.copySource.set(source);
  }

  private resetCopy(): void {
    this.copySource.set('line');
    this.copyTicked.set(new Set());
  }

  protected toggleCopy(operationId: EntityId, on: boolean): void {
    this.copyTicked.update((set) => {
      const next = new Set(set);
      if (on) next.add(operationId);
      else next.delete(operationId);
      return next;
    });
  }

  /** Ticks every operation of one station, or clears them when all are ticked. */
  protected toggleStationCopy(ids: readonly EntityId[]): void {
    const all = this.allTicked(ids);
    this.copyTicked.update((set) => {
      const next = new Set(set);
      for (const id of ids) {
        if (all) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }

  protected allTicked(ids: readonly EntityId[]): boolean {
    return ids.length > 0 && ids.every((id) => this.copyTicked().has(id));
  }

  protected idsOf(operations: readonly { id: EntityId }[]): EntityId[] {
    return operations.map((o) => o.id);
  }

  /** Copies the ticked operations (of any station) to the station just saved. */
  private async copyTo(stationId: EntityId): Promise<void> {
    const known = new Set(this.stationOperations.all().map((o) => o.id));
    const ids = [...this.copyTicked()].filter((id) => known.has(id));
    if (!ids.length) return;
    try {
      const copied = await this.stationOperations.copy(stationId, ids);
      this.toast.info(`نُسخت ${copied} عملية للمحطة`);
    } catch (error) {
      this.toast.error('تعذّر نسخ العمليات', error instanceof Error ? error.message : undefined);
    }
  }

  protected openCreate(): void {
    this.editingId.set(null);
    this.resetCopy();
    this.form.reset({ code: '', name: '', hourlyRate: 0, lineId: '' });
    this.form.controls.hourlyRate.enable();
    this.dialogOpen.set(true);
  }

  protected openEdit(workstation: Workstation): void {
    this.editingId.set(workstation.id);
    this.resetCopy();
    this.form.reset({
      code: workstation.code,
      name: workstation.name,
      hourlyRate: workstation.hourlyRate,
      lineId: workstation.lineId ?? '',
    });
    this.form.controls.hourlyRate.disable(); // the price has its own history
    this.dialogOpen.set(true);
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const raw = this.form.getRawValue();
    const value = {
      code: raw.code.trim(),
      name: raw.name.trim(),
      hourlyRate: Math.max(0, raw.hourlyRate || 0),
      // The department is no longer chosen here: a new station has none, an edited one keeps its own.
      departmentId: null,
      lineId: raw.lineId || null,
    };
    const id = this.editingId();
    if (id) {
      this.store.update(id, { code: value.code, name: value.name, lineId: value.lineId });
      this.toast.success('تم تحديث محطة العمل');
      this.dialogOpen.set(false);
      void this.copyTo(id);
      void this.refreshLines();
      return;
    }
    this.saving.set(true);
    try {
      const created = await this.store.create(value);
      this.toast.success('تمت إضافة محطة العمل', value.name);
      await this.copyTo(created.id);
      this.dialogOpen.set(false);
      void this.refreshLines();
    } catch (error) {
      this.toast.error('تعذّرت إضافة محطة العمل', error instanceof Error ? error.message : undefined);
    } finally {
      this.saving.set(false);
    }
  }

  protected async remove(workstation: Workstation): Promise<void> {
    // Spec 21, S13: the server refuses a station that has operations of its own; say so before asking.
    const own = this.stationOperations.countByStation().get(workstation.id) ?? 0;
    if (own > 0) {
      this.toast.error('لا يمكن حذف المحطة', `لها ${own} عملية في «عمليات المحطات». احذف عملياتها أو انقلها إلى محطة أخرى أولاً.`);
      return;
    }
    const accepted = await this.confirm.ask({
      title: 'حذف محطة العمل',
      message: `هل تريد حذف «${workstation.code} — ${workstation.name}»؟ لا تُحذف محطة تستخدمها عمليات أو لها عمليات محطة.`,
      confirmLabel: 'حذف',
      danger: true,
    });
    // A refusal from the server is shown by the store with the server's own message.
    if (accepted && (await this.store.remove(workstation.id))) {
      this.toast.info('تم حذف محطة العمل');
      void this.refreshLines();
    }
  }

  // ---------- price history (L2, L3)

  protected readonly pricesOf = signal<EntityId | null>(null);
  protected readonly priceDialogOpen = signal(false);
  protected readonly priceStation = computed(() => this.store.find(this.pricesOf()));
  protected readonly newRate = signal<number | null>(null);
  protected readonly newRateDate = signal(todayIso());
  protected readonly today = todayIso();

  protected async openPrices(workstation: Workstation): Promise<void> {
    this.pricesOf.set(workstation.id);
    this.newRate.set(null);
    this.newRateDate.set(todayIso());
    this.priceDialogOpen.set(true);
    await this.store.loadRates(workstation.id).catch((error: Error) => this.toast.error('تعذّر تحميل سجل الأسعار', error.message));
  }

  protected addRate(): void {
    const id = this.pricesOf();
    const rate = this.newRate();
    if (!id || rate === null || rate < 0 || !this.newRateDate()) {
      this.toast.warning('أدخل السعر وتاريخ سريانه');
      return;
    }
    this.store.addRate(id, rate, this.newRateDate());
    this.newRate.set(null);
    this.toast.info('أُضيف السعر', 'العمليات الموجودة تحتفظ بسعرها');
  }

  protected removeRate(rateId: EntityId): void {
    const id = this.pricesOf();
    if (id) this.store.removeRate(id, rateId);
  }

  // ---------- production lines (L1)

  protected readonly linesOpen = signal(false);
  protected readonly editingLine = signal<EntityId | null>(null);
  protected readonly lineForm = this.fb.group({
    code: ['', [Validators.required, Validators.maxLength(30)]],
    name: ['', [Validators.required, Validators.maxLength(150)]],
  });

  protected openLines(): void {
    this.editingLine.set(null);
    this.lineForm.reset({ code: '', name: '' });
    this.linesOpen.set(true);
  }

  protected editLine(line: ProductionLine): void {
    this.editingLine.set(line.id);
    this.lineForm.reset({ code: line.code, name: line.name });
  }

  protected async saveLine(): Promise<void> {
    if (this.lineForm.invalid) {
      this.lineForm.markAllAsTouched();
      return;
    }
    const raw = this.lineForm.getRawValue();
    const value = { code: raw.code.trim(), name: raw.name.trim() };
    const id = this.editingLine();
    try {
      if (id) this.lineStore.update(id, value);
      else await this.lineStore.create(value);
      this.toast.success(id ? 'تم تحديث الخط' : 'تمت إضافة الخط', value.name);
      this.editingLine.set(null);
      this.lineForm.reset({ code: '', name: '' });
    } catch (error) {
      this.toast.error('تعذّر حفظ الخط', error instanceof Error ? error.message : undefined);
    }
  }

  protected async removeLine(line: ProductionLine): Promise<void> {
    const accepted = await this.confirm.ask({
      title: 'حذف خط الإنتاج',
      message: `هل تريد حذف «${line.code} — ${line.name}»؟ لا يُحذف خط فيه محطات.`,
      confirmLabel: 'حذف',
      danger: true,
    });
    if (accepted && (await this.lineStore.remove(line.id))) {
      this.toast.info('تم حذف الخط');
      if (this.lineFilter() === line.id) this.setLineFilter('');
    }
  }

  /** The number of stations under each line changes with the stations. */
  private async refreshLines(): Promise<void> {
    await this.store.settled();
    await this.lineStore.load().catch(() => undefined);
  }
}
