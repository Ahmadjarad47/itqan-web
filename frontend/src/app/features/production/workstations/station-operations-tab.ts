import { ChangeDetectionStrategy, Component, computed, inject, model, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { StationOperationStore, WorkstationStore } from '@application/state/routing.store';
import { CanDirective } from '@core/auth/can.directive';
import { ConfirmService } from '@core/feedback/confirm.service';
import { ToastService } from '@core/feedback/toast.service';
import { EntityId, StationOperation } from '@domain/models';
import { NumPipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';
import { Pager } from '@shared/ui/pager/pager';

/** Rows of the table narrowed by station ('' = all) and by a search in the operation or station name. */
export function filterStationOperations(rows: readonly StationOperation[], station: string, search: string): StationOperation[] {
  const text = search.trim().toLowerCase();
  return rows.filter(
    (o) =>
      (!station || o.workstationId === station) &&
      (!text || o.name.toLowerCase().includes(text) || o.workstationName.toLowerCase().includes(text) || o.workstationCode.toLowerCase().includes(text)),
  );
}

/**
 * Part 21: the operations usually done on each station, their own table: added, edited, moved within the station and deleted row by row.
 * They are offered as checkboxes when a component's route is built from a production line.
 */
@Component({
  selector: 'app-station-operations-tab',
  imports: [ReactiveFormsModule, CanDirective, Icon, Modal, EmptyState, Pager, NumPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './station-operations-tab.html',
})
export class StationOperationsTab {
  protected readonly store = inject(StationOperationStore);
  protected readonly stations = inject(WorkstationStore);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly fb = inject(NonNullableFormBuilder);

  /** The station the table is narrowed to ('' = all); the stations tab sets it from a station's count. */
  readonly station = model<string>('');
  protected readonly search = signal('');
  protected readonly loading = signal(true);

  protected readonly pageSize = 15;
  private readonly wantedPage = signal(1);
  private readonly filtered = computed(() => filterStationOperations(this.store.sorted(), this.station(), this.search()));
  protected readonly total = computed(() => this.filtered().length);
  protected readonly page = computed(() => Math.min(this.wantedPage(), Math.max(1, Math.ceil(this.total() / this.pageSize))));
  protected readonly rows = computed(() => {
    const all = this.store.sorted();
    return this.filtered()
      .slice((this.page() - 1) * this.pageSize, this.page() * this.pageSize)
      .map((op) => {
        const siblings = all.filter((o) => o.workstationId === op.workstationId);
        return { op, first: siblings[0]?.id === op.id, last: siblings[siblings.length - 1]?.id === op.id };
      });
  });

  constructor() {
    this.store
      .load()
      .catch((error: Error) => this.toast.error('تعذّر تحميل عمليات المحطات', error.message))
      .finally(() => this.loading.set(false));
  }

  protected setStation(value: string): void {
    this.station.set(value);
    this.wantedPage.set(1);
  }

  protected setSearch(value: string): void {
    this.search.set(value);
    this.wantedPage.set(1);
  }

  protected goTo(page: number): void {
    this.wantedPage.set(page);
  }

  // ---------- add / edit

  protected readonly dialogOpen = signal(false);
  protected readonly editingId = signal<EntityId | null>(null);
  protected readonly saving = signal(false);
  protected readonly form = this.fb.group({
    workstationId: ['', Validators.required],
    name: ['', [Validators.required, Validators.maxLength(150)]],
    setupMinutes: [15, [Validators.required, Validators.min(0)]],
    runMinutesPerUnit: [30, [Validators.required, Validators.min(0)]],
  });

  protected openCreate(): void {
    this.editingId.set(null);
    this.form.reset({ workstationId: this.station() || (this.stations.sorted()[0]?.id ?? ''), name: '', setupMinutes: 15, runMinutesPerUnit: 30 });
    this.dialogOpen.set(true);
  }

  protected openEdit(op: StationOperation): void {
    this.editingId.set(op.id);
    this.form.reset({ workstationId: op.workstationId, name: op.name, setupMinutes: op.setupMinutes, runMinutesPerUnit: op.runMinutesPerUnit });
    this.dialogOpen.set(true);
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const raw = this.form.getRawValue();
    const value = {
      workstationId: raw.workstationId,
      name: raw.name.trim(),
      setupMinutes: Math.max(0, Number(raw.setupMinutes) || 0),
      runMinutesPerUnit: Math.max(0, Number(raw.runMinutesPerUnit) || 0),
    };
    if (!value.name) {
      this.toast.warning('اكتب اسم العملية');
      return;
    }
    const id = this.editingId();
    this.saving.set(true);
    try {
      if (id) {
        await this.store.update(id, value);
        this.toast.success('تم تعديل العملية', value.name);
      } else {
        await this.store.create(value);
        this.toast.success('أُضيفت العملية', value.name);
      }
      this.dialogOpen.set(false);
    } catch (error) {
      this.toast.error('تعذّر حفظ العملية', error instanceof Error ? error.message : undefined);
    } finally {
      this.saving.set(false);
    }
  }

  protected async move(op: StationOperation, step: -1 | 1): Promise<void> {
    await this.store.move(op.id, step).catch((error: Error) => this.toast.error('تعذّر تحريك العملية', error.message));
  }

  protected async remove(op: StationOperation): Promise<void> {
    const accepted = await this.confirm.ask({
      title: 'حذف عملية المحطة',
      message: `حذف «${op.name}» من ${op.workstationName}؟ المسارات التي أُضيفت منها لا تتغيّر.`,
      confirmLabel: 'حذف',
      danger: true,
    });
    if (accepted && (await this.store.remove(op.id))) this.toast.info('تم حذف العملية');
  }
}
