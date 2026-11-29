import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, model, signal, untracked } from '@angular/core';
import { PagedQuery } from '@application/state/paged-query';
import { InventoryStore } from '@application/state/inventory.store';
import { EntityId, Material, UNIT_LABELS } from '@domain/models';
import { NumPipe } from '@shared/pipes/format.pipes';
import { Icon } from '@shared/ui/icon/icon';

const PICKER_SIZE = 20;

/** Picks a product card by typing its code (رمز بطاقة العنصر) or name. */
@Component({
  selector: 'app-item-picker',
  imports: [Icon, NumPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(focusout)': 'onBlur($event)' },
  template: `
    <div class="box" [class.box--sm]="small()">
      <app-icon name="search" [size]="15" />
      <input
        class="input"
        [class.input--sm]="small()"
        [placeholder]="placeholder()"
        [value]="open() ? term() : label()"
        (focus)="onFocus()"
        (input)="type($any($event.target).value)"
        (keydown.enter)="$event.preventDefault(); pickFirst()"
        (keydown.escape)="open.set(false)"
      />
      @if (value() && !open()) {
        <button type="button" class="clear" aria-label="مسح" (click)="value.set(null)"><app-icon name="x" [size]="13" /></button>
      }
    </div>
    @if (open()) {
      <div class="menu" role="listbox">
        @for (m of matches(); track m.id) {
          <button type="button" class="opt" role="option" (mousedown)="$event.preventDefault()" (click)="pick(m.id)">
            <span class="code">{{ m.code }}</span>
            <span class="name">{{ m.name }}</span>
            <span class="subtle num">{{ m.stock | num }} {{ units[m.unit] }}</span>
          </button>
        } @empty {
          <div class="empty">{{ searching() ? 'جارٍ البحث…' : 'لا توجد بطاقة مطابقة' }}</div>
        }
        @if (more() > 0) {
          <div class="empty">و{{ more().toLocaleString('en') }} بطاقة أخرى — اكتب لتضييق البحث</div>
        }
      </div>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: block;
      min-width: 220px;
    }
    .box {
      position: relative;
      display: flex;
      align-items: center;
    }
    .box app-icon {
      position: absolute;
      inset-inline-start: 11px;
      color: var(--text-subtle);
      pointer-events: none;
    }
    .input {
      padding-inline-start: 34px;
      padding-inline-end: 30px;
    }
    .clear {
      position: absolute;
      inset-inline-end: 8px;
      border: 0;
      background: none;
      color: var(--text-subtle);
      cursor: pointer;
      display: grid;
    }
    .menu {
      position: absolute;
      z-index: 30;
      inset-inline: 0;
      top: calc(100% + 4px);
      max-height: 280px;
      overflow-y: auto;
      background: var(--surface);
      border: 1px solid var(--border-strong);
      border-radius: var(--radius);
      box-shadow: var(--shadow-lg);
      padding: 4px;
    }
    .opt {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      padding: 8px 10px;
      border: 0;
      border-radius: 8px;
      background: none;
      color: var(--text);
      font: inherit;
      font-size: 13px;
      text-align: start;
      cursor: pointer;
    }
    .opt:hover {
      background: var(--primary-soft);
    }
    .name {
      flex: 1;
    }
    .empty {
      padding: 10px;
      color: var(--text-subtle);
      font-size: 13px;
    }
  `,
})
export class ItemPicker {
  private readonly inventory = inject(InventoryStore);

  readonly value = model<EntityId | null>(null);
  readonly placeholder = input('رمز بطاقة العنصر أو اسمه');
  readonly small = input(false);

  protected readonly units = UNIT_LABELS;
  protected readonly term = signal('');
  protected readonly open = signal(false);

  protected readonly label = computed(() => {
    const m = this.inventory.find(this.value());
    return m ? `${m.code} — ${m.name}` : '';
  });

  /** The first matching cards, searched by the server over every card. */
  private readonly search = new PagedQuery<{ q: string }, Material>({ q: '' }, PICKER_SIZE, ({ q }, page, size) =>
    this.inventory.page({ q, categoryId: '', natureId: '', warehouseId: '', level: '', sort: 'code' }, page, size),
  );
  protected readonly matches = this.search.items;
  protected readonly searching = this.search.loading;
  protected readonly more = computed(() => Math.max(0, this.search.total() - this.matches().length));

  constructor() {
    // A value set from outside may be a card no screen has listed.
    effect(() => {
      const id = this.value();
      untracked(() => void this.inventory.ensure(id));
    });
    inject(DestroyRef).onDestroy(() => this.search.destroy());
  }

  protected type(term: string): void {
    this.term.set(term);
    this.open.set(true);
    this.search.patch({ q: term.trim() }, { debounce: true });
  }

  protected onFocus(): void {
    this.term.set('');
    this.open.set(true);
    this.search.patch({ q: '' });
  }

  protected onBlur(event: FocusEvent): void {
    const host = event.currentTarget as HTMLElement;
    if (!host.contains(event.relatedTarget as Node | null)) this.open.set(false);
  }

  protected pick(id: EntityId): void {
    this.value.set(id);
    this.open.set(false);
  }

  /** Enter: the card with exactly this code, else the first of what the server answers for the typed text. */
  protected async pickFirst(): Promise<void> {
    const term = this.term().trim();
    if (this.search.filter().q !== term || this.search.loading() || !this.search.answered()) {
      this.search.patchQuietly({ q: term });
      await this.search.reload();
    }
    const first = this.matches().find((m) => m.code.toUpperCase() === term.toUpperCase()) ?? this.matches()[0];
    if (first) this.pick(first.id);
  }
}
