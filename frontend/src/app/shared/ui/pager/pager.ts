import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/** Page navigation under a server-paged table: which records are shown, out of how many, and the way to the others. */
@Component({
  selector: 'app-pager',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="subtle num" role="status">
      @if (total()) {
        عرض {{ from().toLocaleString('en') }}–{{ to().toLocaleString('en') }} من {{ total().toLocaleString('en') }}
      } @else {
        لا نتائج
      }
    </span>
    <nav class="buttons" aria-label="التنقل بين الصفحات">
      <button type="button" class="btn btn--sm" [disabled]="page() <= 1" (click)="pageChange.emit(1)">الأولى</button>
      <button type="button" class="btn btn--sm" [disabled]="page() <= 1" (click)="pageChange.emit(page() - 1)">السابقة</button>
      <span class="num current">صفحة {{ page().toLocaleString('en') }} من {{ pages().toLocaleString('en') }}</span>
      <button type="button" class="btn btn--sm" [disabled]="page() >= pages()" (click)="pageChange.emit(page() + 1)">التالية</button>
      <button type="button" class="btn btn--sm" [disabled]="page() >= pages()" (click)="pageChange.emit(pages())">الأخيرة</button>
    </nav>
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
    .current {
      font-size: 13px;
      padding-inline: 6px;
    }
  `,
})
export class Pager {
  readonly page = input.required<number>();
  readonly pageSize = input.required<number>();
  readonly total = input.required<number>();
  readonly pageChange = output<number>();

  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));
  protected readonly from = computed(() => (this.page() - 1) * this.pageSize() + 1);
  protected readonly to = computed(() => Math.min(this.total(), this.page() * this.pageSize()));
}
