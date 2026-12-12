import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { Icon } from '../ui/icon/icon';
import { ArchiveViewer } from './archive-viewer';
import { DrawioViewer } from './drawio-viewer';
import { DxfFileViewer } from './dxf-viewer';
import { ImageViewer } from './image-viewer';
import { ModelViewer } from './model-viewer';
import { OfficeViewer } from './office-viewer';
import { PdfViewer } from './pdf-viewer';
import { SolidWorksViewer } from './solidworks-viewer';
import { TextViewer } from './text-viewer';
import { viewerFor } from './viewer-registry';

export type PreviewStatus = 'none' | 'pending' | 'ready' | 'failed';

/** Shows one file with the viewer its extension calls for; heavy viewers are loaded only when needed. */
@Component({
  selector: 'app-file-viewer',
  imports: [Icon, PdfViewer, ImageViewer, TextViewer, DxfFileViewer, ModelViewer, OfficeViewer, ArchiveViewer, DrawioViewer, SolidWorksViewer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: block; height: 100%; }
    .viewer { height: 100%; }
    .info { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 48px 20px; text-align: center; color: var(--text-muted); background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); }
    .info h3 { margin: 0; color: var(--text); }
  `,
  template: `
    @switch (view()) {
      @case ('pdf') {
        @defer {
          <app-pdf-viewer class="viewer" [blob]="blob()!" [fileName]="fileName()" />
        }
      }
      @case ('image') {
        @defer {
          <app-image-viewer class="viewer" [blob]="blob()!" [fileName]="fileName()" />
        }
      }
      @case ('text') {
        @defer {
          <app-text-viewer class="viewer" [blob]="blob()!" [fileName]="fileName()" />
        }
      }
      @case ('dxf') {
        @defer {
          <app-dxf-viewer class="viewer" [blob]="blob()!" [fileName]="fileName()" />
        }
      }
      @case ('dwg-ready') {
        @defer {
          <app-dxf-viewer class="viewer" [blob]="previewBlob()!" [fileName]="fileName()" />
        }
      }
      @case ('model3d') {
        @defer {
          <app-model-viewer class="viewer" [blob]="blob()!" [fileName]="fileName()" />
        }
      }
      @case ('archive') {
        @defer {
          <app-archive-viewer class="viewer" [blob]="blob()!" [fileName]="fileName()" />
        }
      }
      @case ('drawio') {
        @defer {
          <app-drawio-viewer class="viewer" [blob]="blob()!" [fileName]="fileName()" />
        }
      }
      @case ('solidworks') {
        @defer {
          <app-solidworks-viewer class="viewer" [blob]="blob()!" [fileName]="fileName()" (download)="download.emit()" />
        }
      }
      @case ('office') {
        @defer {
          <app-office-viewer class="viewer" [fileId]="fileId()!" [fileName]="fileName()" (unavailable)="unavailableFor.set(fileId())" />
        }
      }
      @default {
        <div class="info">
          <app-icon name="file" [size]="32" />
          <h3>{{ message() }}</h3>
          <button type="button" class="btn btn--primary" (click)="download.emit()">
            <app-icon name="download" /> تنزيل
          </button>
        </div>
      }
    }
  `,
})
export class FileViewer {
  /** Not needed for Office files: the editor loads the file itself. */
  readonly blob = input<Blob | null>(null);
  /** The stored file's id; lets Office files open in the editor. */
  readonly fileId = input<string | null>(null);
  readonly fileName = input.required<string>();
  readonly previewBlob = input<Blob | null>(null);
  readonly previewStatus = input<PreviewStatus>('none');
  readonly download = output<void>();
  /** The file whose editor turned out to be unavailable (so moving to another file tries again). */
  protected readonly unavailableFor = signal<string | null>(null);

  /** The viewer to show: a registry kind, 'dwg-ready' for a DWG with a DXF copy, or 'card'. */
  protected readonly view = computed(() => {
    const kind = viewerFor(this.fileName());
    if (kind === 'dwg') {
      return this.previewStatus() === 'ready' && this.previewBlob() ? 'dwg-ready' : 'card';
    }
    if (kind === 'office') return this.fileId() && this.unavailableFor() !== this.fileId() ? 'office' : 'card';
    return kind === 'none' ? 'card' : kind;
  });

  protected readonly message = computed(() => {
    const kind = viewerFor(this.fileName());
    if (kind === 'office') return this.fileId() ? 'محرر المستندات غير متاح الآن، يمكنك تنزيل الملف' : 'سيتم فتحه في محرر المستندات';
    if (kind === 'dwg') {
      switch (this.previewStatus()) {
        case 'pending':
          return 'جاري تجهيز المعاينة…';
        case 'failed':
          return 'تعذّر تجهيز المعاينة';
      }
    }
    return 'لا يمكن عرض هذا النوع داخل التطبيق';
  });
}
