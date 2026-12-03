import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { areaPath, linePath, niceMax, xAt, yAt } from './chart-geometry';

export type ChartTone = 'primary' | 'accent' | 'success' | 'warning' | 'danger' | 'info';

export interface ChartSeries {
  readonly label: string;
  readonly values: readonly number[];
  readonly tone: ChartTone;
}

const W = 600;
const H = 200;

/**
 * A time chart, as lines with a soft area or as grouped bars, with a value axis, a legend and a tooltip on hover or focus.
 * Time runs left to right as on any calendar; a hidden table carries the same figures for screen readers.
 */
@Component({
  selector: 'app-time-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="legend">
      @for (s of series(); track s.label) {
        <span><i [class]="'swatch tone-' + s.tone"></i>{{ s.label }}</span>
      }
    </div>
    <div class="plot" dir="ltr">
      <div class="axis">
        @for (tick of ticks(); track $index) {
          <span>{{ format()(tick) }}</span>
        }
      </div>
      <svg
        [attr.viewBox]="'0 0 ' + width + ' ' + height"
        preserveAspectRatio="none"
        role="img"
        [attr.aria-label]="summary()"
        (mouseleave)="active.set(null)"
      >
        @for (tick of ticks(); track $index) {
          <line class="grid" x1="0" [attr.x2]="width" [attr.y1]="y(tick)" [attr.y2]="y(tick)" vector-effect="non-scaling-stroke" />
        }
        @if (kind() === 'line') {
          @for (s of series(); track s.label; let first = $first) {
            @if (first) {
              <path [class]="'area tone-' + s.tone" [attr.d]="area(s.values)" />
            }
            <path [class]="'line tone-' + s.tone" [attr.d]="line(s.values)" vector-effect="non-scaling-stroke" />
          }
        } @else {
          @for (bar of bars(); track $index) {
            <rect [class]="'bar tone-' + bar.tone" [attr.x]="bar.x" [attr.y]="bar.y" [attr.width]="bar.w" [attr.height]="bar.h" rx="2" />
          }
        }
        @for (label of labels(); track $index; let i = $index) {
          <rect
            class="hit"
            [attr.x]="slotX(i)"
            y="0"
            [attr.width]="slotWidth()"
            [attr.height]="height"
            (mouseenter)="active.set(i)"
          />
        }
        @if (active() !== null) {
          <line class="cursor" [attr.x1]="pointX(active()!)" [attr.x2]="pointX(active()!)" y1="0" [attr.y2]="height" vector-effect="non-scaling-stroke" />
        }
      </svg>
      @if (active() !== null) {
        @let i = active()!;
        <div class="tip" [style.left.%]="tipLeft(i)">
          <strong>{{ labels()[i] }}</strong>
          @for (s of series(); track s.label) {
            <span><i [class]="'swatch tone-' + s.tone"></i>{{ s.label }}: <b class="num">{{ format()(s.values[i] ?? 0) }}</b></span>
          }
        </div>
      }
    </div>
    <div class="x-labels" dir="ltr">
      @for (label of edgeLabels(); track $index) {
        <span>{{ label }}</span>
      }
    </div>
    <table class="sr-only">
      <caption>{{ summary() }}</caption>
      <thead>
        <tr>
          <th scope="col">الفترة</th>
          @for (s of series(); track s.label) {
            <th scope="col">{{ s.label }}</th>
          }
        </tr>
      </thead>
      <tbody>
        @for (label of labels(); track $index; let i = $index) {
          <tr>
            <th scope="row">{{ label }}</th>
            @for (s of series(); track s.label) {
              <td>{{ format()(s.values[i] ?? 0) }}</td>
            }
          </tr>
        }
      </tbody>
    </table>
  `,
  styles: `
    :host { display: block; position: relative; }
    .legend { display: flex; flex-wrap: wrap; gap: 14px; font-size: 12.5px; color: var(--text-muted); margin-bottom: 10px; }
    .legend span, .tip span { display: inline-flex; align-items: center; gap: 6px; }
    .swatch { width: 10px; height: 10px; border-radius: 3px; background: currentColor; display: inline-block; }
    .plot { position: relative; display: grid; grid-template-columns: auto 1fr; gap: 8px; height: 200px; }
    .axis { display: flex; flex-direction: column-reverse; justify-content: space-between; font-size: 11px; color: var(--text-subtle); text-align: end; min-width: 28px; }
    .axis span { transform: translateY(50%); }
    .axis span:last-child { transform: translateY(0); }
    .axis span:first-child { transform: translateY(0); }
    svg { width: 100%; height: 100%; overflow: visible; }
    .grid { stroke: var(--border); stroke-width: 1; }
    .cursor { stroke: var(--text-subtle); stroke-width: 1; stroke-dasharray: 3 3; }
    .line { fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linejoin: round; stroke-linecap: round; }
    .area { fill: currentColor; opacity: 0.12; }
    .bar { fill: currentColor; }
    .hit { fill: transparent; }
    .x-labels { display: flex; justify-content: space-between; font-size: 11px; color: var(--text-subtle); margin-top: 6px; padding-left: 36px; }
    .tip {
      position: absolute; top: 4px; transform: translateX(-50%); pointer-events: none; z-index: 2;
      display: flex; flex-direction: column; gap: 3px; padding: 8px 10px; border-radius: var(--radius);
      background: var(--surface); border: 1px solid var(--border); box-shadow: var(--shadow); font-size: 12px; white-space: nowrap;
      direction: rtl;
    }
    .tone-primary { color: var(--primary); }
    .tone-accent { color: var(--accent-strong); }
    .tone-success { color: var(--success); }
    .tone-warning { color: var(--warning); }
    .tone-danger { color: var(--danger); }
    .tone-info { color: var(--info); }
    .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
  `,
})
export class TimeChart {
  readonly series = input.required<readonly ChartSeries[]>();
  /** One label per point, oldest first. */
  readonly labels = input.required<readonly string[]>();
  readonly kind = input<'line' | 'bar'>('line');
  readonly summary = input.required<string>();
  readonly format = input<(value: number) => string>((value) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 1, notation: 'compact' }).format(value));

  protected readonly width = W;
  protected readonly height = H;
  protected readonly active = signal<number | null>(null);

  private readonly count = computed(() => this.labels().length);
  protected readonly max = computed(() => niceMax(Math.max(0, ...this.series().flatMap((s) => s.values))));
  protected readonly ticks = computed(() => [0, 0.25, 0.5, 0.75, 1].map((f) => f * this.max()));
  protected readonly edgeLabels = computed(() => {
    const labels = this.labels();
    if (labels.length <= 2) return labels;
    return [labels[0], labels[Math.floor((labels.length - 1) / 2)], labels[labels.length - 1]];
  });
  protected readonly slotWidth = computed(() => W / Math.max(1, this.count()));
  protected readonly bars = computed(() => {
    const series = this.series();
    const slot = this.slotWidth();
    const w = (slot * 0.72) / Math.max(1, series.length);
    return series.flatMap((s, k) =>
      s.values.map((v, i) => {
        const y = yAt(v, this.max(), H);
        return { tone: s.tone, x: i * slot + slot * 0.14 + k * w, y, w: Math.max(1, w - 1), h: H - y };
      }),
    );
  });

  protected y(value: number): number {
    return yAt(value, this.max(), H);
  }

  protected line(values: readonly number[]): string {
    return linePath(values, W, H, this.max());
  }

  protected area(values: readonly number[]): string {
    return areaPath(values, W, H, this.max());
  }

  /** Where point `i` sits: on the line's vertex, or in the middle of its bar group. */
  protected pointX(i: number): number {
    return this.kind() === 'line' ? xAt(i, this.count(), W) : (i + 0.5) * this.slotWidth();
  }

  /** The tooltip follows the point but stays inside the chart. */
  protected tipLeft(i: number): number {
    return Math.min(85, Math.max(15, (this.pointX(i) / W) * 100));
  }

  protected slotX(i: number): number {
    return this.kind() === 'line' ? this.pointX(i) - this.slotWidth() / 2 : i * this.slotWidth();
  }
}
