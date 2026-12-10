import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, output, signal, untracked } from '@angular/core';
import { EntityId } from '@domain/models';
import { AttachmentGateway } from '@domain/ports/attachment.gateway';

const API_PATH = '/web-apps/apps/api/documents/api.js';

const scripts = new Map<string, Promise<void>>();

/** Adds the Document Server's api.js once per server; it defines window.DocsAPI. */
function loadDocsApi(serverUrl: string): Promise<void> {
  if (window.DocsAPI) return Promise.resolve();
  const src = `${serverUrl.replace(/\/+$/, '')}${API_PATH}`;
  let loading = scripts.get(src);
  if (!loading) {
    loading = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scripts.delete(src);
        script.remove();
        reject(new Error('OnlyOffice api.js could not be loaded'));
      };
      document.head.appendChild(script);
    });
    scripts.set(src, loading);
  }
  return loading;
}

let counter = 0;

/** Opens an Office file in the OnlyOffice editor; the editor saves through the server when it closes. */
@Component({
  selector: 'app-office-viewer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: block; position: relative; height: 100%; min-height: 75vh; background: var(--surface-sunken); border: 1px solid var(--border); border-radius: var(--radius); overflow: hidden; }
    .editor { position: absolute; inset: 0; }
    .status { position: absolute; inset: 0; display: flex; flex-direction: column; gap: 12px; align-items: center; justify-content: center; color: var(--text-muted); background: var(--surface-sunken); }
    .error { color: var(--danger); }
  `,
  template: `
    <div class="editor"><div [id]="placeholderId"></div></div>
    @if (state() === 'loading') {
      <div class="status" role="status">جاري فتح المحرر…</div>
    } @else if (state() === 'error') {
      <div class="status error" role="alert">
        <strong>تعذّر فتح المحرر</strong>
        <button type="button" class="btn btn--sm" (click)="retry()">إعادة المحاولة</button>
      </div>
    }
  `,
})
export class OfficeViewer {
  private readonly gateway = inject(AttachmentGateway);

  readonly fileId = input.required<EntityId>();
  readonly fileName = input('');
  /** The editor is off or the file is not an Office document: the host falls back to its info card. */
  readonly unavailable = output<void>();

  protected readonly placeholderId = `office-editor-${++counter}`;
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');

  private editor: DocsApiEditor | null = null;
  private sequence = 0;
  private readonly attempt = signal(0);

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.sequence++;
      this.destroyEditor();
    });
    effect(() => {
      const id = this.fileId();
      this.attempt();
      untracked(() => void this.open(id));
    });
  }

  protected retry(): void {
    this.attempt.update((n) => n + 1);
  }

  private async open(id: EntityId): Promise<void> {
    const sequence = ++this.sequence;
    this.destroyEditor();
    this.state.set('loading');
    try {
      const session = await this.gateway.officeSession(id);
      if (sequence !== this.sequence) return;
      if (!session) {
        this.unavailable.emit();
        return;
      }
      await loadDocsApi(session.documentServerUrl);
      if (sequence !== this.sequence) return;
      const docs = window.DocsAPI;
      if (!docs) throw new Error('DocsAPI is missing');
      const config = { width: '100%', height: '100%', ...(session.config as object) };
      this.editor = new docs.DocEditor(this.placeholderId, config);
      this.state.set('ready');
    } catch {
      if (sequence !== this.sequence) return;
      this.state.set('error');
    }
  }

  private destroyEditor(): void {
    try {
      this.editor?.destroyEditor();
    } catch {
      // the editor may already be gone
    }
    this.editor = null;
  }
}
