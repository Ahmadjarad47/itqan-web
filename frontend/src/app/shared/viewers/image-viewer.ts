import { ChangeDetectionStrategy, Component, computed, effect, untracked, input, OnDestroy, signal } from '@angular/core';

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 16;

/** Picture with zoom buttons, mouse-wheel zoom and drag to pan. */
@Component({
  selector: 'app-image-viewer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './viewer.scss',
  template: `
    <div class="toolbar">
      <button type="button" class="btn btn--ghost btn--sm" aria-label="تكبير" (click)="zoomBy(1.25)">+</button>
      <button type="button" class="btn btn--ghost btn--sm" aria-label="تصغير" (click)="zoomBy(0.8)">−</button>
      <button type="button" class="btn btn--ghost btn--sm" (click)="fit()">ملاءمة</button>
      <span class="level">{{ percent() }}%</span>
    </div>
    <div
      class="stage pan"
      [class.dragging]="dragging()"
      (wheel)="onWheel($event)"
      (pointerdown)="onDown($event)"
      (pointermove)="onMove($event)"
      (pointerup)="onUp($event)"
      (pointercancel)="onUp($event)"
    >
      @if (url(); as src) {
        <img
          [src]="src"
          [alt]="fileName()"
          draggable="false"
          [style.transform]="transform()"
        />
      }
    </div>
  `,
  styles: `
    .level { margin-inline-start: auto; color: var(--text-muted); font-size: 13px; }
    .pan { cursor: grab; touch-action: none; display: grid; place-items: center; }
    .pan.dragging { cursor: grabbing; }
    img { max-width: 100%; max-height: 100%; transform-origin: center; user-select: none; }
  `,
})
export class ImageViewer implements OnDestroy {
  readonly blob = input.required<Blob>();
  readonly fileName = input('');

  protected readonly url = signal<string | null>(null);
  protected readonly scale = signal(1);
  private readonly offset = signal({ x: 0, y: 0 });
  protected readonly dragging = signal(false);
  protected readonly percent = computed(() => Math.round(this.scale() * 100));
  protected readonly transform = computed(() => {
    const { x, y } = this.offset();
    return `translate(${x}px, ${y}px) scale(${this.scale()})`;
  });

  private last: { x: number; y: number } | null = null;

  constructor() {
    effect(() => {
      const next = URL.createObjectURL(this.blob());
      untracked(() => this.revoke());
      this.url.set(next);
      untracked(() => this.fit());
    });
  }

  ngOnDestroy(): void {
    this.revoke();
  }

  protected zoomBy(factor: number): void {
    this.scale.update((s) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, s * factor)));
  }

  protected fit(): void {
    this.scale.set(1);
    this.offset.set({ x: 0, y: 0 });
  }

  protected onWheel(event: WheelEvent): void {
    event.preventDefault();
    this.zoomBy(event.deltaY < 0 ? 1.1 : 1 / 1.1);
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
    this.offset.update((o) => ({ x: o.x + dx, y: o.y + dy }));
  }

  protected onUp(event: PointerEvent): void {
    this.last = null;
    this.dragging.set(false);
    (event.currentTarget as HTMLElement).releasePointerCapture?.(event.pointerId);
  }

  private revoke(): void {
    const current = this.url();
    if (current) URL.revokeObjectURL(current);
  }
}
