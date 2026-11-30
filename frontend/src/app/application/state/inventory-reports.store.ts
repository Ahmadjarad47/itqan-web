import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import { ToastService } from '@core/feedback/toast.service';
import { EntityId } from '@domain/models';
import {
  CriticalItem,
  ExpiringLot,
  InventoryDashboard,
  HistoryFilter,
  InventoryReportsGateway,
  MaterialLedger,
  MovingItem,
  SimilarMaterial,
  StagnantItem,
} from '@domain/ports/inventory-reports.gateway';
import { SuggestionFilter, SupplyRequestFilter } from '@domain/ports/supply-requests';
import { InventoryStore } from './inventory.store';

/** Wait after the last change before the open reports are read again (a burst of movements counts as one change). */
export const REPORT_REFRESH_DELAY_MS = 400;

/**
 * One report read from the server: its rows, a loading flag and the server's message when the read failed.
 * `load(params)` reads it; `reload()` reads it again with the last parameters while a screen still uses it
 * (`attach()` when the screen starts to use it, `detach()` when it is done). A slow reply that was overtaken by a newer read is dropped.
 */
export class Report<P, T> {
  readonly data = signal<T | undefined>(undefined);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  private params: P | undefined;
  private key: string | undefined;
  private users = 0;
  private ticket = 0;

  constructor(
    private readonly fetch: (params: P) => Promise<T>,
    private readonly fail: (message: string) => void,
    /** What the answer is about: while it stays the same, the previous answer is shown during a new read. */
    private readonly subject: (params: P) => string = (params) => JSON.stringify(params ?? null),
  ) {}

  /** True while a screen uses this report. */
  get isActive(): boolean {
    return this.users > 0;
  }

  async load(params: P): Promise<void> {
    const key = this.subject(params);
    // Other parameters (another warehouse or period): do not show the previous answer meanwhile.
    if (key !== this.key) this.data.set(undefined);
    this.key = key;
    this.params = params;
    await this.run();
  }

  async reload(): Promise<void> {
    if (this.isActive && this.key !== undefined) await this.run();
  }

  /** Forgets the answer and any read on its way (the text it searched for is gone). */
  clear(): void {
    this.ticket++;
    this.key = undefined;
    this.data.set(undefined);
    this.error.set(null);
    this.loading.set(false);
  }

  /** A screen starts to use this report (several may share it). */
  attach(): void {
    this.users++;
  }

  /** A screen is done with it: when nobody uses it any more it is not read again and a read on its way is dropped. */
  detach(): void {
    this.users = Math.max(0, this.users - 1);
    if (this.users === 0) {
      this.ticket++;
      this.loading.set(false);
    }
  }

  private async run(): Promise<void> {
    const ticket = ++this.ticket;
    this.loading.set(true);
    try {
      const result = await this.fetch(this.params as P);
      if (ticket !== this.ticket) return;
      this.data.set(result);
      this.error.set(null);
    } catch (error) {
      if (ticket !== this.ticket) return;
      const message = error instanceof Error ? error.message : 'تعذّر تحميل التقرير.';
      this.error.set(message);
      this.fail(message);
    } finally {
      if (ticket === this.ticket) this.loading.set(false);
    }
  }
}

export interface ScopedQuery {
  readonly warehouseId: EntityId | null;
}
export interface PeriodQuery extends ScopedQuery {
  readonly days: number;
}
export interface MovingQuery extends PeriodQuery {
  readonly limit: number;
}

/**
 * The inventory reports, read from the server (one source of truth for the numbers): the warehouse dashboard, the four
 * warehouse reports, supply suggestions, the card ledger and the duplicate check.
 * Every report a screen has loaded is read again (after a short delay) when the inventory changed: see `InventoryStore.revision`.
 */
@Injectable({ providedIn: 'root' })
export class InventoryReportsStore {
  private readonly gateway = inject(InventoryReportsGateway);
  private readonly inventory = inject(InventoryStore);
  private readonly toast = inject(ToastService);

  private readonly reports: Report<never, unknown>[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  readonly dashboard = this.track(new Report<void, InventoryDashboard>(() => this.gateway.dashboard(), this.failure('تعذّر تحميل لوحة المستودعات')));
  readonly critical = this.track(new Report<ScopedQuery, CriticalItem[]>((q) => this.gateway.critical(q.warehouseId), this.failure('تعذّر تحميل الحالات الحرجة')));
  readonly expiring = this.track(new Report<PeriodQuery, ExpiringLot[]>((q) => this.gateway.expiring(q.warehouseId, q.days), this.failure('تعذّر تحميل تقرير الصلاحية')));
  readonly moving = this.track(new Report<MovingQuery, MovingItem[]>((q) => this.gateway.moving(q.warehouseId, q.days, q.limit), this.failure('تعذّر تحميل العناصر الأكثر حركة')));
  readonly stagnant = this.track(new Report<PeriodQuery, StagnantItem[]>((q) => this.gateway.stagnant(q.warehouseId, q.days), this.failure('تعذّر تحميل العناصر الراكدة')));
  /** The open card's ledger (balance and cost after each movement, remaining batches). */
  readonly ledger = this.track(new Report<EntityId, MaterialLedger>((id) => this.gateway.ledger(id), this.failure('تعذّر تحميل سجل العنصر')));

  constructor() {
    let first = true;
    effect(() => {
      this.inventory.revision();
      if (first) {
        first = false;
        return;
      }
      untracked(() => this.refresh());
    });
  }

  /** One page of a card's history, for a screen that pages it itself. */
  history(materialId: EntityId, filter: HistoryFilter, page: number, pageSize: number) {
    return this.gateway.history(materialId, filter, page, pageSize);
  }

  /** One page of the cards under their minimum, for a screen that pages them itself. */
  supplySuggestions(filter: SuggestionFilter, page: number, pageSize: number) {
    return this.gateway.supplySuggestions(filter, page, pageSize);
  }

  /** One page of the supply requests with the figures over all of them. */
  supplyRequests(filter: SupplyRequestFilter, page: number, pageSize: number) {
    return this.gateway.supplyRequests(filter, page, pageSize);
  }

  /** A search for cards that look like a text (the card wizard keeps one per text it checks). It is not read again on its own. */
  similarSearch(): Report<string, SimilarMaterial[]> {
    return new Report<string, SimilarMaterial[]>((text) => this.gateway.similar(text), this.failure('تعذّر فحص التكرار'));
  }

  /** Reads again, after a short delay, every report a screen is using. Calls close together become one read. */
  refresh(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void Promise.all(this.reports.map((r) => r.reload())), REPORT_REFRESH_DELAY_MS);
  }

  private track<P, T>(report: Report<P, T>): Report<P, T> {
    this.reports.push(report as unknown as Report<never, unknown>);
    return report;
  }

  private failure(title: string): (message: string) => void {
    return (message) => this.toast.error(title, message);
  }
}
