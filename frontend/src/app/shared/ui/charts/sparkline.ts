import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { areaPath, linePath, niceMax } from './chart-geometry';

/** A small trend line with no axes. Decorative: the figure it belongs to carries the meaning. */
@Component({
  selector: 'app-sparkline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    @if (values().length > 1) {
      <svg [attr.viewBox]="'0 0 ' + width + ' ' + height" preserveAspectRatio="none" dir="ltr">
        <path class="area" [attr.d]="area()" />
        <path class="line" [attr.d]="line()" vector-effect="non-scaling-stroke" />
      </svg>
    }
  `,
  styles: `
    :host { display: block; height: 34px; color: var(--spark, var(--primary)); }
    svg { width: 100%; height: 100%; overflow: visible; }
    .line { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linejoin: round; stroke-linecap: round; }
    .area { fill: currentColor; opacity: 0.1; }
  `,
})
export class Sparkline {
  readonly values = input<readonly number[]>([]);
  protected readonly width = 100;
  protected readonly height = 30;
  private readonly max = computed(() => niceMax(Math.max(0, ...this.values())));
  protected readonly line = computed(() => linePath(this.values(), this.width, this.height, this.max()));
  protected readonly area = computed(() => areaPath(this.values(), this.width, this.height, this.max()));
}
