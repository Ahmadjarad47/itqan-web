import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import { EntityId } from '@domain/models';
import { InventoryReportsGateway, MaterialLedger } from '@domain/ports/inventory-reports.gateway';
import { InventoryStore } from './inventory.store';

/**
 * The valuation ledgers of the cards a form is working with, as the server computes them from every movement. A screen
 * asks for a card with `need` and reads it with `get`; when the inventory changes, the asked-for cards are read again.
 */
@Injectable({ providedIn: 'root' })
export class CardLedgers {
  private readonly gateway = inject(InventoryReportsGateway);
  private readonly inventory = inject(InventoryStore);
  private readonly ledgers = signal<ReadonlyMap<EntityId, MaterialLedger>>(new Map());
  private readonly wanted = new Set<EntityId>();
  private generation = 0;

  constructor() {
    let seen: number | undefined;
    effect(() => {
      const revision = this.inventory.revision();
      if (seen !== undefined && revision !== seen) untracked(() => this.refresh());
      seen = revision;
    });
  }

  /** Undefined until the server has answered: show no cost rather than a wrong one. */
  get(id: EntityId | null | undefined): MaterialLedger | undefined {
    return id ? this.ledgers().get(id) : undefined;
  }

  need(...ids: readonly (EntityId | null | undefined)[]): void {
    for (const id of ids) {
      if (!id || this.wanted.has(id)) continue;
      this.wanted.add(id);
      void this.read(id, this.generation);
    }
  }

  private refresh(): void {
    this.generation++;
    // The old figures are out of date from now on.
    this.ledgers.set(new Map());
    for (const id of this.wanted) void this.read(id, this.generation);
  }

  private async read(id: EntityId, generation: number): Promise<void> {
    try {
      const ledger = await this.gateway.ledger(id);
      if (generation === this.generation) this.ledgers.update((map) => new Map(map).set(id, ledger));
    } catch {
      this.wanted.delete(id); // asked again next time
    }
  }
}
