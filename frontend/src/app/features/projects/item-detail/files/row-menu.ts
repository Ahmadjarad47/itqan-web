import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output, signal } from '@angular/core';
import { Icon } from '@shared/ui/icon/icon';

export interface RowMenuItem {
  readonly key: string;
  readonly label: string;
  readonly icon: string;
  readonly danger?: boolean;
}

/** The "⋮" button of a row or card and the small list it opens. */
@Component({
  selector: 'app-row-menu',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'open.set(false)',
    // A scroll still gliding when the button is clicked (smooth scrolling) must not close the list: it follows the button instead.
    '(window:resize)': 'follow()',
    '(window:scroll)': 'follow()',
  },
  template: `
    <button type="button" class="btn btn--ghost btn--icon btn--sm trigger" aria-haspopup="menu" [attr.aria-expanded]="open()" [attr.aria-label]="label()" (click)="toggle()">
      <app-icon name="more" [size]="16" />
    </button>
    @if (open()) {
      <ul class="list" role="menu" [style.top.px]="place().top" [style.left.px]="place().left">
        @for (item of items(); track item.key) {
          <li role="none">
            <button type="button" role="menuitem" class="item" [class.item--danger]="item.danger" (click)="choose(item.key)">
              <app-icon [name]="item.icon" [size]="15" /> {{ item.label }}
            </button>
          </li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: inline-block;
      z-index: 2;
    }
    .list {
      position: fixed;
      width: 180px;
      box-sizing: border-box;
      margin: 0;
      padding: 6px;
      list-style: none;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      box-shadow: var(--shadow);
      z-index: 20;
    }
    .item {
      all: unset;
      box-sizing: border-box;
      width: 100%;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 10px;
      border-radius: var(--radius-sm);
      font-size: 13px;
      cursor: pointer;
      color: var(--text);
    }
    .item:hover,
    .item:focus-visible {
      background: var(--primary-soft);
      color: var(--primary);
    }
    .item--danger {
      color: var(--danger);
    }
    .item--danger:hover,
    .item--danger:focus-visible {
      background: var(--danger-soft);
      color: var(--danger);
    }
  `,
})
export class RowMenu {
  readonly items = input.required<readonly RowMenuItem[]>();
  readonly label = input('خيارات');
  readonly chosen = output<string>();

  protected readonly open = signal(false);
  /** Where the list opens: under the button (above it near the bottom), kept inside the window. */
  protected readonly place = signal({ top: 0, left: 0 });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected toggle(): void {
    if (this.open()) {
      this.open.set(false);
      return;
    }
    this.placeUnderButton();
    this.open.set(true);
  }

  /** Keeps an open list next to its button while the page scrolls or resizes; closes it once the button is out of sight. */
  protected follow(): void {
    if (!this.open()) return;
    const button = this.host.nativeElement.getBoundingClientRect();
    if (button.bottom < 0 || button.top > window.innerHeight) {
      this.open.set(false);
      return;
    }
    this.placeUnderButton();
  }

  private placeUnderButton(): void {
    const button = this.host.nativeElement.getBoundingClientRect();
    const width = 180;
    const height = this.items().length * 36 + 14;
    const margin = 8;
    // RTL: the list's right edge sits under the button's right edge, unless that leaves the window.
    let left = button.right - width;
    left = Math.min(Math.max(left, margin), window.innerWidth - width - margin);
    const below = button.bottom + 4;
    const top = below + height > window.innerHeight - margin ? Math.max(margin, button.top - height - 4) : below;
    this.place.set({ top, left });
  }

  protected choose(key: string): void {
    this.open.set(false);
    this.chosen.emit(key);
  }

  protected onDocumentClick(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.open.set(false);
  }
}
