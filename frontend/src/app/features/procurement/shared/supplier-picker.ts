import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, output, untracked } from '@angular/core';
import { PagedQuery } from '@application/state/paged-query';
import { SupplierStore } from '@application/state/supplier.store';
import { EntityId, Supplier } from '@domain/models';

const PICKER_SIZE = 50;

/** Chooses a supplier: the server searches every supplier by name, category, contact or city. */
@Component({
  selector: 'app-supplier-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <input
      type="search"
      class="input"
      [class.input--sm]="small()"
      placeholder="ابحث عن مورد"
      aria-label="البحث عن مورد"
      [value]="search.filter().q"
      (input)="search.patch({ q: $any($event.target).value }, { debounce: true })"
      (keydown.enter)="$event.preventDefault()"
    />
    <select class="select" [class.input--sm]="small()" aria-label="المورد" (change)="picked.emit($any($event.target).value)">
      <option value="" [selected]="!value()">{{ emptyLabel() }}</option>
      @for (s of options(); track s.id) {
        <option [value]="s.id" [selected]="s.id === value()">{{ s.name }}</option>
      }
      @if (more() > 0) {
        <option disabled>و{{ more().toLocaleString('en') }} مورد آخر — اكتب لتضييق البحث</option>
      }
    </select>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 180px;
    }
  `,
})
export class SupplierPicker {
  private readonly suppliers = inject(SupplierStore);

  readonly value = input<EntityId | ''>('');
  readonly emptyLabel = input('—');
  readonly small = input(false);
  /** Suppliers that may not be chosen again. */
  readonly exclude = input<readonly EntityId[]>([]);
  readonly picked = output<EntityId | ''>();

  protected readonly search = new PagedQuery<{ q: string }, Supplier>({ q: '' }, PICKER_SIZE, ({ q }, page, size) =>
    this.suppliers.search({ q: q.trim(), category: '' }, page, size),
  );

  /** The first matches, with the chosen one on top when the search does not show it. */
  protected readonly options = computed(() => {
    const excluded = new Set(this.exclude());
    const matches = this.search.items().filter((s) => !excluded.has(s.id));
    const chosen = this.suppliers.find(this.value() || null);
    return chosen && !matches.some((s) => s.id === chosen.id) ? [chosen, ...matches] : matches;
  });
  protected readonly more = computed(() => Math.max(0, this.search.total() - this.search.items().length));

  constructor() {
    effect(() => {
      this.suppliers.revision();
      untracked(() => void this.search.reload());
    });
    // A value set from outside may be a supplier no screen has listed.
    effect(() => {
      const id = this.value();
      untracked(() => void this.suppliers.ensureMany([id]));
    });
    inject(DestroyRef).onDestroy(() => this.search.destroy());
  }
}
