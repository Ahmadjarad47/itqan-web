import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, output, untracked } from '@angular/core';
import { PagedQuery } from '@application/state/paged-query';
import { EmployeeStore } from '@application/state/organization.store';
import { Employee, EntityId } from '@domain/models';

const PICKER_SIZE = 20;

/** The chosen employee: their id, and the name to show without listing everyone. */
export interface PickedEmployee {
  readonly id: EntityId;
  readonly name: string;
}

/** Chooses an active employee: the server searches everyone by name, job title or email, a page at a time. */
@Component({
  selector: 'app-employee-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(focusin)': 'start()' },
  template: `
    <input
      type="search"
      class="input"
      placeholder="ابحث بالاسم أو المسمى"
      aria-label="البحث عن موظف"
      [value]="search.filter().q"
      (input)="search.patch({ q: $any($event.target).value }, { debounce: true })"
      (keydown.enter)="$event.preventDefault()"
    />
    <select class="select" aria-label="الشخص المعني" (change)="choose($any($event.target).value)">
      <option value="" [selected]="!value()">— غير محدد —</option>
      @if (chosen(); as c) {
        <option [value]="c.id" selected>{{ c.name }}</option>
      }
      @for (e of options(); track e.id) {
        <option [value]="e.id">{{ e.name }} — {{ e.title }}</option>
      }
      @if (more() > 0) {
        <option disabled>و{{ more().toLocaleString('en') }} موظف آخر — اكتب لتضييق البحث</option>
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
export class EmployeePicker {
  private readonly employees = inject(EmployeeStore);

  readonly value = input<EntityId | ''>('');
  /** The chosen employee's name as the record that holds them carries it. */
  readonly valueName = input<string | null>(null);
  readonly picked = output<PickedEmployee | null>();

  protected readonly search = new PagedQuery<{ q: string }, Employee>({ q: '' }, PICKER_SIZE, ({ q }, page, size) =>
    this.employees.search({ q: q.trim(), roleId: '', departmentId: '', status: 'active' }, page, size),
  );

  /** The chosen one is always listed first, whatever the search shows. */
  protected readonly chosen = computed(() => {
    const id = this.value();
    if (!id) return null;
    return { id, name: this.employees.find(id)?.name ?? this.valueName() ?? '—' };
  });

  protected readonly options = computed(() => this.search.items().filter((e) => e.id !== this.value()));
  protected readonly more = computed(() => Math.max(0, this.search.total() - this.search.items().length));

  private started = false;

  constructor() {
    // A chosen person whose name neither the record nor this app holds (a restored draft) is read alone.
    effect(() => {
      const id = this.value();
      if (id && !this.valueName()) untracked(() => void this.employees.ensure(id));
    });
    inject(DestroyRef).onDestroy(() => this.search.destroy());
  }

  /** Reads the first people when the employee reaches for the picker. */
  protected start(): void {
    if (this.started) return;
    this.started = true;
    void this.search.reload();
  }

  protected choose(id: string): void {
    const name = this.employees.find(id)?.name ?? (id === this.value() ? this.valueName() : null);
    this.picked.emit(id ? { id, name: name ?? '' } : null);
  }
}
