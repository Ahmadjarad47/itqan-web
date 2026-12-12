import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import { Icon } from '../ui/icon/icon';
import { ImageViewer } from './image-viewer';
import { extractSolidWorksPreview } from './solidworks-preview';

const KINDS: Record<string, string> = { sldprt: 'قطعة', sldasm: 'تجميعة', slddrw: 'رسم' };

/** SolidWorks files cannot be drawn in a browser; shows the thumbnail stored inside the file, when there is one. */
@Component({
  selector: 'app-solidworks-viewer',
  imports: [Icon, ImageViewer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: flex; flex-direction: column; height: 100%; min-height: 0; gap: 8px; }
    .note { display: flex; align-items: center; gap: 12px; padding: 8px 12px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); color: var(--text-muted); font-size: 13px; }
    .note span { flex: 1; }
    .note strong { color: var(--text); }
    app-image-viewer { flex: 1; min-height: 0; }
    .info { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 48px 20px; text-align: center; color: var(--text-muted); background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); }
    .info h3 { margin: 0; color: var(--text); }
  `,
  template: `
    @if (loading()) {
      <div class="info">جاري التحميل…</div>
    } @else if (previewBlob(); as preview) {
      <div class="note">
        <span><strong>{{ kindLabel() }}</strong> — معاينة مصغّرة محفوظة داخل ملف SolidWorks — لفتح النموذج كاملاً نزّل الملف وافتحه في SolidWorks أو eDrawings</span>
        <button type="button" class="btn btn--sm btn--primary" (click)="download.emit()">
          <app-icon name="download" /> تنزيل
        </button>
      </div>
      <app-image-viewer [blob]="preview" [fileName]="fileName()" />
    } @else {
      <div class="info">
        <app-icon name="file" [size]="32" />
        <h3>لا توجد معاينة محفوظة داخل هذا الملف</h3>
        <p>لفتح النموذج كاملاً نزّل الملف وافتحه في SolidWorks أو eDrawings</p>
        <button type="button" class="btn btn--sm btn--primary" (click)="download.emit()">
          <app-icon name="download" /> تنزيل
        </button>
      </div>
    }
  `,
})
export class SolidWorksViewer {
  readonly blob = input.required<Blob>();
  readonly fileName = input('');
  readonly download = output<void>();

  protected readonly loading = signal(true);
  protected readonly previewBlob = signal<Blob | null>(null);
  protected readonly kindLabel = computed(() => {
    const ext = this.fileName().split('.').pop()?.toLowerCase() ?? '';
    const kind = KINDS[ext];
    return kind ? `${kind} SolidWorks` : 'ملف SolidWorks';
  });

  constructor() {
    effect((onCleanup) => {
      const source = this.blob();
      let cancelled = false;
      onCleanup(() => (cancelled = true));
      this.loading.set(true);
      this.previewBlob.set(null);
      source
        .arrayBuffer()
        .then((buffer) => extractSolidWorksPreview(new Uint8Array(buffer))?.blob ?? null)
        .catch(() => null)
        .then((preview) => {
          if (cancelled) return;
          this.previewBlob.set(preview);
          this.loading.set(false);
        });
    });
  }
}
