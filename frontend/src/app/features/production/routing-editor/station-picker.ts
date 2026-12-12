import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { WorkstationStore } from '@application/state/routing.store';
import { EntityId, Workstation } from '@domain/models';
import { NumPipe } from '@shared/pipes/format.pipes';
import { Icon } from '@shared/ui/icon/icon';

/** Picks a station / machine by typing part of its code or name; the stations are already loaded, so it filters them here. */
@Component({
  selector: 'app-station-picker',
  imports: [Icon, NumPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(focusout)': 'onBlur($event)' },
  template: `
    <div class="box">
      <app-icon name="search" [size]="15" />
      <input
        class="input"
        data-testid="station-picker"
        [placeholder]="placeholder()"
        [value]="open() ? term() : label()"
        (focus)="onFocus()"
        (input)="type($any($event.target).value)"
        (keydown.enter)="$event.preventDefault(); pickFirst()"
        (keydown.escape)="close($event)"
      />
      @if (value() && !open()) {
        <button type="button" class="clear" aria-label="مسح" (click)="changed.emit(null)"><app-icon name="x" [size]="13" /></button>
      }
    </div>
    @if (open()) {
      <div class="menu" role="listbox">
        @for (ws of matches(); track ws.id) {
          <button type="button" class="opt" role="option" [class.opt--on]="ws.id === value()" (mousedown)="$event.preventDefault()" (click)="pick(ws.id)">
            <span class="code ltr">{{ ws.code }}</span>
            <span class="name">{{ ws.name }}</span>
            <span class="subtle num">{{ ws.hourlyRate | num }} $/ساعة</span>
          </button>
        } @empty {
          <div class="empty">لا توجد محطة مطابقة</div>
        }
      </div>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: block;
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
      width: 100%;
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
    .opt:hover,
    .opt--on {
      background: var(--primary-soft);
    }
    .code {
      font-weight: 600;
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
export class StationPicker {
  private readonly stations = inject(WorkstationStore);

  readonly value = input<EntityId | null>(null);
  readonly placeholder = input('ابحث برمز المحطة أو اسمها');
  readonly changed = output<EntityId | null>();

  protected readonly term = signal('');
  protected readonly open = signal(false);

  protected readonly label = computed(() => {
    const ws = this.stations.find(this.value());
    return ws ? `${ws.code} — ${ws.name} (سعرها اليوم ${ws.hourlyRate} $/ساعة)` : '';
  });

  protected readonly matches = computed(() => matchStations(this.stations.sorted(), this.term()));

  protected type(term: string): void {
    this.term.set(term);
    this.open.set(true);
  }

  protected onFocus(): void {
    this.term.set('');
    this.open.set(true);
  }

  /** Escape closes the list first; the drawer around it closes only on the next Escape. */
  protected close(event: Event): void {
    if (!this.open()) return;
    event.stopPropagation();
    this.open.set(false);
  }

  protected onBlur(event: FocusEvent): void {
    const host = event.currentTarget as HTMLElement;
    if (!host.contains(event.relatedTarget as Node | null)) this.open.set(false);
  }

  protected pick(id: EntityId): void {
    this.open.set(false);
    if (id !== this.value()) this.changed.emit(id);
  }

  /** Enter: the station with exactly this code, else the first match. */
  protected pickFirst(): void {
    const term = this.term().trim().toUpperCase();
    const list = this.matches();
    const first = list.find((ws) => ws.code.toUpperCase() === term) ?? list[0];
    if (first) this.pick(first.id);
  }
}

/** Every word typed must appear in the station's code or name (case ignored). */
export function matchStations(stations: readonly Workstation[], term: string): readonly Workstation[] {
  const words = term.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return stations;
  return stations.filter((ws) => {
    const text = `${ws.code} ${ws.name}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
