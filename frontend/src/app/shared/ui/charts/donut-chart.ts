import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { donutArcs } from './chart-geometry';
import { ChartTone } from './time-chart';

export interface DonutSlice {
  readonly label: string;
  readonly value: number;
  readonly tone: ChartTone | 'muted';
}

/** A share of a whole: a ring with the total in its middle and a legend with each part's count and percentage. */
@Component({
  selector: 'app-donut-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ring">
      <svg viewBox="0 0 120 120" role="img" [attr.aria-label]="summary()">
        <circle cx="60" cy="60" r="47" class="track" />
        @for (arc of arcs(); track $index; let i = $index) {
          @if (arc.path) {
            <path [attr.d]="arc.path" [class]="'tone-' + slices()[i].tone" />
          }
        }
      </svg>
      <div class="center">
        <strong class="num">{{ total() }}</strong>
        <span>{{ caption() }}</span>
      </div>
    </div>
    <ul class="legend">
      @for (slice of slices(); track slice.label; let i = $index) {
        <li>
          <i [class]="'swatch tone-' + slice.tone"></i>
          <span class="label">{{ slice.label }}</span>
          <strong class="num">{{ slice.value }}</strong>
          <span class="pct num">{{ percent(arcs()[i].fraction) }}</span>
        </li>
      }
    </ul>
  `,
  styles: `
    :host { display: flex; align-items: center; gap: 20px; flex-wrap: wrap; }
    .ring { position: relative; width: 132px; height: 132px; flex: none; }
    svg { width: 100%; height: 100%; }
    .track { fill: none; stroke: var(--surface-muted, var(--border)); stroke-width: 18; }
    path { fill: currentColor; transition: opacity 0.2s; }
    path:hover { opacity: 0.85; }
    .center { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; }
    .center strong { font-size: 22px; line-height: 1.1; }
    .center span { font-size: 11px; color: var(--text-subtle); }
    .legend { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; flex: 1; min-width: 160px; }
    li { display: grid; grid-template-columns: auto 1fr auto 44px; align-items: center; gap: 8px; font-size: 13px; }
    .label { color: var(--text-muted); }
    .pct { color: var(--text-subtle); font-size: 12px; text-align: end; }
    .swatch { width: 10px; height: 10px; border-radius: 3px; background: currentColor; }
    .tone-primary { color: var(--primary); }
    .tone-accent { color: var(--accent); }
    .tone-success { color: var(--success); }
    .tone-warning { color: var(--warning); }
    .tone-danger { color: var(--danger); }
    .tone-info { color: var(--info); }
    .tone-muted { color: var(--border-strong); }
  `,
})
export class DonutChart {
  readonly slices = input.required<readonly DonutSlice[]>();
  readonly caption = input('');
  readonly summary = input.required<string>();

  protected readonly total = computed(() => this.slices().reduce((sum, s) => sum + s.value, 0));
  protected readonly arcs = computed(() => donutArcs(this.slices().map((s) => s.value), 60, 18));

  protected percent(fraction: number): string {
    return `${Math.round(fraction * 100)}%`;
  }
}
