import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/** How many pages are shown on each side of the current one. */
const AROUND = 2;

/**
 * The page numbers to offer: the first, the last and those around the current one; `null` stands for a gap. Near an end
 * the window stays as wide, and a gap that would hide a single page shows that page.
 */
export function pageNumbers(page: number, pages: number): (number | null)[] {
  const width = AROUND * 2 + 1;
  const start = Math.max(1, Math.min(page - AROUND, pages - width + 1));
  const shown = new Set([1, pages]);
  for (let n = start; n <= Math.min(pages, start + width - 1); n++) shown.add(n);
  const result: (number | null)[] = [];
  let previous = 0;
  for (const n of [...shown].sort((a, b) => a - b)) {
    if (n - previous === 2) result.push(n - 1);
    else if (n - previous > 2) result.push(null);
    result.push(n);
    previous = n;
  }
  return result;
}

/** Page navigation under a server-paged table: which records are shown, out of how many, and the way to the others. */
@Component({
  selector: 'app-pager',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (waiting()) {
      <p class="waiting" role="status">
        <span class="spinner" aria-hidden="true"></span>
        جارٍ تحميل الصفحة {{ page().toLocaleString('en') }}…
      </p>
    }
    <span class="subtle num" role="status">
      @if (total()) {
        عرض {{ from().toLocaleString('en') }}–{{ to().toLocaleString('en') }} من {{ total().toLocaleString('en') }}
      } @else {
        لا نتائج
      }
    </span>
    @if (pages() > 1) {
      <nav class="buttons" aria-label="التنقل بين الصفحات">
        <button type="button" class="btn btn--sm" [disabled]="page() <= 1" (click)="pageChange.emit(page() - 1)">السابقة</button>
        @for (n of numbers(); track $index) {
          @if (n === null) {
            <span class="gap" aria-hidden="true">…</span>
          } @else {
            <button
              type="button"
              class="btn btn--sm num number"
              [class.btn--primary]="n === page()"
              [attr.aria-current]="n === page() ? 'page' : null"
              [attr.aria-label]="'صفحة ' + n"
              (click)="pageChange.emit(n)"
            >{{ n.toLocaleString('en') }}</button>
          }
        }
        <button type="button" class="btn btn--sm" [disabled]="page() >= pages()" (click)="pageChange.emit(page() + 1)">التالية</button>
      </nav>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
      justify-content: space-between;
      padding: 12px 16px;
      border-top: 1px solid var(--border);
    }
    .buttons {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
    }
    .waiting {
      display: flex;
      flex-basis: 100%;
      gap: 10px;
      align-items: center;
      justify-content: center;
      min-height: 160px;
      margin: 0;
      color: var(--text-subtle);
    }
    .spinner {
      width: 20px;
      height: 20px;
      border: 2px solid var(--border-strong);
      border-top-color: var(--primary);
      border-radius: 50%;
      animation: turn 0.8s linear infinite;
    }
    @keyframes turn {
      to {
        transform: rotate(360deg);
      }
    }
    .number {
      min-width: 34px;
      justify-content: center;
    }
    .gap {
      color: var(--text-subtle);
      padding-inline: 2px;
    }
  `,
})
export class Pager {
  readonly page = input.required<number>();
  readonly pageSize = input.required<number>();
  readonly total = input.required<number>();
  /** The asked page is not on screen yet. */
  readonly waiting = input(false);
  readonly pageChange = output<number>();

  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));
  protected readonly numbers = computed(() => pageNumbers(this.page(), this.pages()));
  protected readonly from = computed(() => (this.page() - 1) * this.pageSize() + 1);
  protected readonly to = computed(() => Math.min(this.total(), this.page() * this.pageSize()));
}
