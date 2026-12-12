import { ChangeDetectionStrategy, Component, effect, forwardRef, input, signal } from '@angular/core';
import { Icon } from '../ui/icon/icon';
import { FileViewer } from './file-viewer';
import {
  type Fflate,
  type ZipEntry,
  MAX_INLINE_BYTES,
  entryBaseName,
  entryFolder,
  fileCountLabel,
  formatBytes,
  listZipEntries,
  loadFflate,
  readZipEntry,
} from './zip-entries';

/** Lists the files inside a ZIP archive; one can be opened in the matching viewer or downloaded. */
@Component({
  selector: 'app-archive-viewer',
  // forwardRef: FileViewer imports this component too, so the ES-module cycle must resolve lazily.
  imports: [forwardRef(() => FileViewer), Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './viewer.scss',
  styles: `
    .scroll { overflow: auto; background: var(--surface); }
    .count { margin-inline-start: auto; color: var(--text-muted); font-size: 13px; }
    .opened { flex: 1; min-height: 0; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { padding: 6px 10px; text-align: start; border-block-end: 1px solid var(--border); }
    th { background: var(--surface-sunken); position: sticky; inset-block-start: 0; }
    tbody tr:hover { background: var(--surface-sunken); }
    .ltr { direction: ltr; unicode-bidi: plaintext; }
    .muted { color: var(--text-muted); }
    .actions { display: flex; gap: 4px; white-space: nowrap; }
    .note { padding: 8px 12px; color: var(--danger); }
  `,
  template: `
    @if (opened(); as entry) {
      <div class="toolbar">
        <button type="button" class="btn btn--ghost btn--sm" (click)="close()">
          <app-icon name="arrow-right" [size]="15" /> العودة إلى محتويات الأرشيف
        </button>
        <span class="count ltr">{{ entry.name }}</span>
      </div>
      <app-file-viewer class="opened" [blob]="entryBlob()" [fileName]="entry.name" (download)="downloadEntry(entry)" />
    } @else {
      <div class="toolbar">
        <span class="count">{{ countLabel(entries().length) }}</span>
      </div>
      <div class="stage scroll">
        @if (failed()) {
          <div class="status error">تعذّر قراءة الأرشيف</div>
        } @else if (loaded() && entries().length === 0) {
          <div class="status">الأرشيف فارغ</div>
        } @else if (entries().length) {
          @if (message()) {
            <div class="note">{{ message() }}</div>
          }
          <table>
            <thead>
              <tr><th>الملف</th><th>المجلد</th><th>الحجم</th><th></th></tr>
            </thead>
            <tbody>
              @for (entry of entries(); track entry.name) {
                <tr>
                  <td class="ltr">{{ base(entry.name) }}</td>
                  <td class="ltr muted">{{ folder(entry.name) || '—' }}</td>
                  <td class="muted">{{ size(entry.size) }}</td>
                  <td class="actions">
                    <button type="button" class="btn btn--sm" (click)="open(entry)">عرض</button>
                    <button type="button" class="btn btn--ghost btn--sm" aria-label="تنزيل" (click)="downloadEntry(entry)">
                      <app-icon name="download" [size]="15" />
                    </button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        }
      </div>
    }
  `,
})
export class ArchiveViewer {
  readonly blob = input.required<Blob>();
  readonly fileName = input('');

  protected readonly countLabel = fileCountLabel;

  protected readonly entries = signal<ZipEntry[]>([]);
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);
  protected readonly message = signal('');
  protected readonly opened = signal<ZipEntry | null>(null);
  protected readonly entryBlob = signal<Blob>(new Blob());

  protected readonly base = entryBaseName;
  protected readonly folder = entryFolder;
  protected readonly size = formatBytes;

  private fflate: Fflate | null = null;
  private bytes = new Uint8Array(0);

  constructor() {
    effect((onCleanup) => {
      let live = true;
      onCleanup(() => (live = false));
      const blob = this.blob();
      this.loaded.set(false);
      this.failed.set(false);
      this.opened.set(null);
      this.message.set('');
      this.entries.set([]);
      void (async () => {
        try {
          const [fflate, buffer] = await Promise.all([loadFflate(), blob.arrayBuffer()]);
          if (!live) return;
          const bytes = new Uint8Array(buffer);
          const entries = listZipEntries(fflate, bytes);
          this.fflate = fflate;
          this.bytes = bytes;
          this.entries.set(entries);
        } catch {
          if (live) this.failed.set(true);
        }
        if (live) this.loaded.set(true);
      })();
    });
  }

  protected open(entry: ZipEntry): void {
    this.message.set('');
    if (entry.size > MAX_INLINE_BYTES) {
      this.message.set('الملف كبير جداً للعرض، يمكنك تنزيله');
      return;
    }
    const data = this.read(entry);
    if (!data) return;
    this.entryBlob.set(new Blob([data as BlobPart]));
    this.opened.set(entry);
  }

  protected close(): void {
    this.opened.set(null);
  }

  /** Saves one entry through a temporary link. */
  protected downloadEntry(entry: ZipEntry): void {
    const data = this.read(entry);
    if (!data) return;
    const url = URL.createObjectURL(new Blob([data as BlobPart]));
    const a = document.createElement('a');
    a.href = url;
    a.download = entryBaseName(entry.name);
    a.click();
    URL.revokeObjectURL(url);
  }

  private read(entry: ZipEntry): Uint8Array | null {
    try {
      const data = this.fflate ? readZipEntry(this.fflate, this.bytes, entry.name) : null;
      if (!data) this.message.set('تعذّر قراءة الملف');
      return data;
    } catch {
      this.message.set('تعذّر قراءة الملف');
      return null;
    }
  }
}
