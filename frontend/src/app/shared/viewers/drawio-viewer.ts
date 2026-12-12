import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { DrawioPage, parseDrawio } from './drawio';

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 8;

/**
 * Read-only draw.io / diagrams.net diagram. Built-in, best-effort renderer: the file is parsed here and drawn
 * as SVG by the template (no HTML injection, nothing is sent anywhere).
 */
@Component({
  selector: 'app-drawio-viewer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet],
  styleUrl: './viewer.scss',
  template: `
    <div class="toolbar">
      @if (pages().length > 1) {
        <div class="pages">
          @for (p of pages(); track $index) {
            <button
              type="button"
              class="btn btn--ghost btn--sm"
              dir="auto"
              [class.is-active]="$index === pageIndex()"
              (click)="selectPage($index)"
            >
              {{ p.name }}
            </button>
          }
        </div>
      }
      <div class="zoom">
        <button type="button" class="btn btn--ghost btn--sm" aria-label="تكبير" (click)="zoomBy(1.25)">+</button>
        <button type="button" class="btn btn--ghost btn--sm" aria-label="تصغير" (click)="zoomBy(0.8)">−</button>
        <button type="button" class="btn btn--ghost btn--sm" (click)="fit()">ملاءمة</button>
        <span class="level">{{ percent() }}%</span>
      </div>
    </div>
    <div
      #stage
      class="stage pan"
      [class.dragging]="dragging()"
      (wheel)="onWheel($event)"
      (pointerdown)="onDown($event)"
      (pointermove)="onMove($event)"
      (pointerup)="onUp($event)"
      (pointercancel)="onUp($event)"
    >
      @if (state() === 'loading') {
        <div class="status">جاري التحميل…</div>
      } @else if (state() === 'error') {
        <div class="status error">تعذّر قراءة المخطط</div>
      } @else if (page(); as pg) {
        <svg
          class="canvas"
          width="100%"
          height="100%"
          role="img"
          [attr.aria-label]="fileName()"
          [style.background]="pg.background ?? '#ffffff'"
        >
          <g [attr.transform]="transform()">
            @for (s of pg.shapes; track $index) {
              @if (s.kind !== 'group') {
                <g [attr.opacity]="s.opacity">
                  @if (s.image; as href) {
                    <image
                      [attr.href]="href"
                      [attr.x]="s.x"
                      [attr.y]="s.y"
                      [attr.width]="s.width"
                      [attr.height]="s.height"
                      preserveAspectRatio="xMidYMid meet"
                    />
                  }
                  @if (s.outline; as d) {
                    <path
                      [attr.d]="d"
                      [attr.fill]="s.fill"
                      [attr.stroke]="s.stroke"
                      [attr.stroke-width]="s.strokeWidth"
                      [attr.stroke-dasharray]="s.dash"
                    />
                  }
                  @if (s.header; as hd) {
                    <path
                      [attr.d]="hd.d"
                      [attr.fill]="hd.fill"
                      [attr.stroke]="s.stroke"
                      [attr.stroke-width]="s.strokeWidth"
                      [attr.stroke-dasharray]="s.dash"
                    />
                  }
                  @if (s.detail; as dd) {
                    <path
                      [attr.d]="dd"
                      fill="none"
                      [attr.stroke]="s.stroke"
                      [attr.stroke-width]="s.strokeWidth"
                      [attr.stroke-dasharray]="s.dash"
                    />
                  }
                </g>
                @if (s.label; as l) {
                  <ng-container *ngTemplateOutlet="labelTpl; context: { $implicit: l }" />
                }
              }
            }
            @for (e of pg.edges; track $index) {
              <g [attr.opacity]="e.opacity" fill="none" stroke-linejoin="round" stroke-linecap="round">
                <path
                  [attr.d]="e.d"
                  [attr.stroke]="e.stroke"
                  [attr.stroke-width]="e.strokeWidth"
                  [attr.stroke-dasharray]="e.dash"
                />
                @for (a of e.arrows; track $index) {
                  <path [attr.d]="a.d" [attr.fill]="a.fill" [attr.stroke]="e.stroke" [attr.stroke-width]="e.strokeWidth" />
                }
              </g>
              @for (l of e.labels; track $index) {
                <ng-container *ngTemplateOutlet="labelTpl; context: { $implicit: l }" />
              }
            }
          </g>

          <ng-template #labelTpl let-l>
            <foreignObject
              [attr.x]="l.x"
              [attr.y]="l.y"
              [attr.width]="l.width"
              [attr.height]="l.height"
              [attr.transform]="l.transform"
              class="fo"
            >
              <div
                class="lbl"
                [style.justify-content]="l.align === 'left' ? 'flex-start' : l.align === 'right' ? 'flex-end' : 'center'"
                [style.align-items]="l.valign === 'top' ? 'flex-start' : l.valign === 'bottom' ? 'flex-end' : 'center'"
              >
                <div
                  class="txt"
                  [attr.dir]="l.rtl ? 'rtl' : 'ltr'"
                  [style.text-align]="l.align"
                  [style.font-size.px]="l.fontSize"
                  [style.color]="l.color"
                  [style.font-weight]="l.bold ? '700' : '400'"
                  [style.font-style]="l.italic ? 'italic' : 'normal'"
                  [style.text-decoration]="l.underline ? 'underline' : 'none'"
                  [style.background]="l.background"
                >
                  {{ l.text }}
                </div>
              </div>
            </foreignObject>
          </ng-template>
        </svg>
      }
    </div>
  `,
  styles: `
    .pages { display: flex; gap: 6px; flex: 1; min-width: 0; overflow-x: auto; }
    .pages .btn { white-space: nowrap; flex-shrink: 0; }
    .zoom { display: flex; gap: 6px; align-items: center; margin-inline-start: auto; }
    .level { color: var(--text-muted); font-size: 13px; min-width: 3.5em; text-align: end; }
    .pan { cursor: grab; touch-action: none; user-select: none; }
    .pan.dragging { cursor: grabbing; }
    .canvas { display: block; width: 100%; height: 100%; }
    .fo { overflow: visible; pointer-events: none; }
    .lbl { display: flex; width: 100%; height: 100%; box-sizing: border-box; direction: ltr; line-height: 1.25; }
    .txt { max-width: 100%; white-space: pre-wrap; overflow-wrap: anywhere; }
  `,
})
export class DrawioViewer {
  readonly blob = input.required<Blob>();
  readonly fileName = input('');

  private readonly stage = viewChild<ElementRef<HTMLElement>>('stage');

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly pages = signal<DrawioPage[]>([]);
  protected readonly pageIndex = signal(0);
  protected readonly page = computed(() => this.pages()[this.pageIndex()] ?? null);

  private readonly scale = signal(1);
  private readonly tx = signal(0);
  private readonly ty = signal(0);
  protected readonly dragging = signal(false);
  protected readonly percent = computed(() => Math.round(this.scale() * 100));
  protected readonly transform = computed(() => `translate(${this.tx()} ${this.ty()}) scale(${this.scale()})`);

  private last: { x: number; y: number } | null = null;

  constructor() {
    effect((onCleanup) => {
      let live = true;
      onCleanup(() => (live = false));
      const blob = this.blob();
      untracked(() => {
        this.state.set('loading');
        this.pages.set([]);
        this.pageIndex.set(0);
      });
      blob
        .text()
        .then((xml) => {
          if (!live) return;
          const pages = parseDrawio(xml);
          this.pages.set(pages);
          this.state.set(pages.length ? 'ready' : 'error');
        })
        .catch(() => {
          if (live) this.state.set('error');
        });
    });

    // Fit whenever a page is shown (first load, page change) once the stage exists.
    effect(() => {
      const stage = this.stage();
      const page = this.page();
      if (stage && page) untracked(() => this.fit());
    });
  }

  protected selectPage(index: number): void {
    this.pageIndex.set(index);
  }

  protected fit(): void {
    const page = this.page();
    const el = this.stage()?.nativeElement;
    if (!page) return;
    const w = el?.clientWidth || 800;
    const h = el?.clientHeight || 600;
    const b = page.bounds;
    const s = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min(w / b.width, h / b.height, 2)));
    this.scale.set(s);
    this.tx.set((w - b.width * s) / 2 - b.x * s);
    this.ty.set((h - b.height * s) / 2 - b.y * s);
  }

  protected zoomBy(factor: number, anchor?: { x: number; y: number }): void {
    const el = this.stage()?.nativeElement;
    const cx = anchor?.x ?? (el?.clientWidth ?? 0) / 2;
    const cy = anchor?.y ?? (el?.clientHeight ?? 0) / 2;
    const old = this.scale();
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, old * factor));
    const k = next / old;
    this.tx.update((t) => cx - (cx - t) * k);
    this.ty.update((t) => cy - (cy - t) * k);
    this.scale.set(next);
  }

  protected onWheel(event: WheelEvent): void {
    event.preventDefault();
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.zoomBy(event.deltaY < 0 ? 1.1 : 1 / 1.1, { x: event.clientX - rect.left, y: event.clientY - rect.top });
  }

  protected onDown(event: PointerEvent): void {
    this.last = { x: event.clientX, y: event.clientY };
    this.dragging.set(true);
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
  }

  protected onMove(event: PointerEvent): void {
    if (!this.last) return;
    const dx = event.clientX - this.last.x;
    const dy = event.clientY - this.last.y;
    this.last = { x: event.clientX, y: event.clientY };
    this.tx.update((v) => v + dx);
    this.ty.update((v) => v + dy);
  }

  protected onUp(event: PointerEvent): void {
    this.last = null;
    this.dragging.set(false);
    (event.currentTarget as HTMLElement).releasePointerCapture?.(event.pointerId);
  }
}
