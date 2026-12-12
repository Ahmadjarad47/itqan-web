import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, signal, untracked } from '@angular/core';
import { LineStore, RoutingStore } from '@application/state/routing.store';
import { ToastService } from '@core/feedback/toast.service';
import { EntityId, LineStation } from '@domain/models';
import { NumPipe } from '@shared/pipes/format.pipes';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';
import { addedCount, linePicks, moveStation } from './line-route-picks';

/**
 * Part 21: builds a component's route from a production line. The planner picks a line, its stations appear with their operations as
 * checkboxes; he cancels the stations he does not need, reorders the rest and ticks operations (or none). Everything is added at the end of
 * the route in one request.
 */
@Component({
  selector: 'app-line-route-dialog',
  imports: [Modal, Icon, NumPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './line-route-dialog.html',
  styleUrl: './line-route-dialog.scss',
})
export class LineRouteDialog {
  private readonly lineStore = inject(LineStore);
  private readonly routing = inject(RoutingStore);
  private readonly toast = inject(ToastService);

  readonly open = model(false);
  readonly nodeId = input.required<EntityId>();

  protected readonly lines = this.lineStore.sorted;
  protected readonly lineId = signal<EntityId | ''>('');
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);

  /** The line's stations in the order on screen (by code at first). */
  protected readonly stations = signal<readonly LineStation[]>([]);
  protected readonly cancelled = signal<ReadonlySet<EntityId>>(new Set());
  protected readonly ticked = signal<ReadonlyMap<EntityId, ReadonlySet<EntityId>>>(new Map());

  protected readonly kept = computed(() => this.stations().filter((s) => !this.cancelled().has(s.id)));
  protected readonly dropped = computed(() => this.stations().filter((s) => this.cancelled().has(s.id)));
  private readonly picks = computed(() => linePicks(this.stations(), this.cancelled(), this.ticked()));
  protected readonly count = computed(() => addedCount(this.picks()));

  constructor() {
    // Every opening starts clean, with the lines (and their station counts) read again: stations may have moved since.
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.lineId.set('');
        this.reset([]);
        void this.lineStore.load().catch((error: Error) => this.toast.error('تعذّر تحميل خطوط الإنتاج', error.message));
      });
    });
  }

  private reset(stations: readonly LineStation[]): void {
    this.stations.set(stations);
    this.cancelled.set(new Set());
    this.ticked.set(new Map());
  }

  protected async pickLine(lineId: EntityId | ''): Promise<void> {
    this.lineId.set(lineId);
    this.reset([]);
    if (!lineId) return;
    this.loading.set(true);
    try {
      const stations = await this.lineStore.stations(lineId);
      if (this.lineId() === lineId) this.reset(stations);
    } catch (error) {
      this.toast.error('تعذّر تحميل محطات الخط', error instanceof Error ? error.message : undefined);
    } finally {
      this.loading.set(false);
    }
  }

  protected isTicked(stationId: EntityId, operationId: EntityId | null): boolean {
    return !!operationId && !!this.ticked().get(stationId)?.has(operationId);
  }

  protected tickedCount(stationId: EntityId): number {
    return this.ticked().get(stationId)?.size ?? 0;
  }

  protected toggle(stationId: EntityId, operationId: EntityId | null, on: boolean): void {
    if (!operationId) return;
    this.ticked.update((map) => {
      const set = new Set(map.get(stationId) ?? []);
      if (on) set.add(operationId);
      else set.delete(operationId);
      return new Map(map).set(stationId, set);
    });
  }

  /** Ticks every operation of the station, or clears them when all are ticked. */
  protected toggleAll(station: LineStation): void {
    const ids = station.operations.map((o) => o.id).filter((id): id is EntityId => !!id);
    const all = ids.length > 0 && ids.every((id) => this.isTicked(station.id, id));
    this.ticked.update((map) => new Map(map).set(station.id, new Set(all ? [] : ids)));
  }

  protected allTicked(station: LineStation): boolean {
    return station.operations.length > 0 && this.tickedCount(station.id) === station.operations.length;
  }

  protected cancel(stationId: EntityId): void {
    this.cancelled.update((set) => new Set(set).add(stationId));
  }

  protected restore(stationId: EntityId): void {
    this.cancelled.update((set) => {
      const next = new Set(set);
      next.delete(stationId);
      return next;
    });
  }

  /** Moves a kept station past its kept neighbour (cancelled ones keep their place out of sight). */
  protected move(stationId: EntityId, step: -1 | 1): void {
    const kept = this.kept();
    const index = kept.findIndex((s) => s.id === stationId);
    const neighbour = kept[index + step];
    if (!neighbour) return;
    const all = this.stations();
    const from = all.findIndex((s) => s.id === stationId);
    const to = all.findIndex((s) => s.id === neighbour.id);
    let next = [...all];
    // Step one place at a time until it passes the neighbour.
    for (let i = from; i !== to; i += step) next = moveStation(next, i, step);
    this.stations.set(next);
  }

  protected async add(): Promise<void> {
    const lineId = this.lineId();
    const picks = this.picks();
    if (!lineId || !picks.length) {
      this.toast.warning('اختر محطة واحدة على الأقل');
      return;
    }
    this.saving.set(true);
    try {
      const added = await this.routing.addFromLine(this.nodeId(), lineId, picks);
      this.toast.success('أُضيفت العمليات للمسار', `${added} عملية من ${picks.length} محطة`);
      this.open.set(false);
    } catch (error) {
      this.toast.error('تعذّرت إضافة العمليات', error instanceof Error ? error.message : undefined);
    } finally {
      this.saving.set(false);
    }
  }
}
