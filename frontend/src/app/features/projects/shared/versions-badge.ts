import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Variability } from '@domain/models';

/** Arabic count of versions: one, two, then "N إصدارات". */
export function versionsText(count: number): string {
  return count === 1 ? 'إصدار واحد' : count === 2 ? 'إصداران' : `${count} إصدارات`;
}

/**
 * Part 19: dot badge on a component that has versions ("متغير · 3 إصدارات"), the current version's code in its tooltip.
 * Shown only for a variable component with at least one active version.
 */
@Component({
  selector: 'app-versions-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible()) {
      @if (ball()) {
        <span class="ball" data-testid="versions-ball" role="img" [attr.aria-label]="'متغير · ' + text()" [title]="'متغير · ' + text() + ' — ' + tooltip()">{{ count() }}</span>
      } @else {
        <span class="badge badge--accent badge--dot" data-testid="versions-badge" [title]="tooltip()">متغير · {{ text() }}</span>
      }
    }
  `,
  styles: `
    .ball {
      display: inline-grid;
      place-items: center;
      min-width: 20px;
      height: 20px;
      padding: 0 5px;
      border-radius: 999px;
      background: var(--accent);
      color: var(--wheat-800, #3d2f10);
      font-size: 11px;
      font-weight: 700;
      line-height: 1;
      box-shadow: 0 0 0 2px var(--surface, #fff), 0 2px 6px rgb(0 0 0 / 0.18);
    }
  `,
})
export class VersionsBadge {
  readonly variability = input<Variability | null | undefined>(null);
  readonly count = input<number | undefined>(0);
  readonly current = input<string | null | undefined>(null);
  /** A small round count for tight places (the diagram cards); the full pill otherwise. */
  readonly ball = input(false);

  protected readonly visible = computed(() => this.variability() === 'variable' && (this.count() ?? 0) > 0);
  protected readonly text = computed(() => versionsText(this.count() ?? 0));
  protected readonly tooltip = computed(() => (this.current() ? `الإصدار الحالي: ${this.current()}` : 'لم يُحدَّد إصدار حالي'));
}
