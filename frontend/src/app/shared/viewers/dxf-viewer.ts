import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { SessionStore } from '@application/state/session.store';
import type { DxfViewer } from 'dxf-viewer';

const CLEAR_LIGHT = 0xffffff;
const CLEAR_DARK = 0x111e1c;

/** 2D drawing view (DXF). The library (and three) is imported on demand, never in the initial bundle. */
@Component({
  selector: 'app-dxf-viewer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './viewer.scss',
  template: `
    <div class="toolbar">
      <button type="button" class="btn btn--ghost btn--sm" (click)="fit()">ملاءمة</button>
    </div>
    <div class="stage" #host></div>
    @if (state() === 'loading') {
      <div class="status">جاري التحميل…</div>
    } @else if (state() === 'error') {
      <div class="status error">تعذّر عرض الرسم</div>
    }
  `,
})
export class DxfFileViewer {
  private readonly session = inject(SessionStore);

  readonly blob = input.required<Blob>();
  readonly fileName = input('');

  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');

  private viewer: DxfViewer | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.dispose());

    effect((onCleanup) => {
      const blob = this.blob();
      const el = this.host().nativeElement;
      let url: string | null = null;
      let cancelled = false;
      onCleanup(() => {
        cancelled = true;
        this.dispose();
        if (url) URL.revokeObjectURL(url);
      });

      untracked(() => this.state.set('loading'));
      void (async () => {
        try {
          const { DxfViewer } = await import('dxf-viewer');
          if (cancelled) return;
          const viewer = new DxfViewer(el, { autoResize: true, antialias: true });
          this.viewer = viewer;
          viewer.SetClearColor(this.clearColor());
          url = URL.createObjectURL(blob);
          await viewer.Load({
            url,
            fonts: null,
            workerFactory: () => new Worker(new URL('./dxf-viewer.worker', import.meta.url), { type: 'module' }),
          });
          if (!cancelled) this.state.set('ready');
        } catch {
          if (!cancelled) this.state.set('error');
        }
      })();
    });

    effect(() => {
      const color = this.clearColor();
      this.viewer?.SetClearColor(color);
    });
  }

  protected fit(): void {
    const bounds = this.viewer?.GetBounds();
    if (bounds) this.viewer?.FitView(bounds.minX, bounds.maxX, bounds.minY, bounds.maxY, 0.1);
  }

  private clearColor(): number {
    return this.session.theme() === 'dark' ? CLEAR_DARK : CLEAR_LIGHT;
  }

  private dispose(): void {
    this.viewer?.Destroy();
    this.viewer = null;
  }
}
