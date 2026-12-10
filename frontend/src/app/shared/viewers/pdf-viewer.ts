import { ChangeDetectionStrategy, Component, computed, effect, untracked, inject, input, OnDestroy, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';

/** Shows a PDF with the browser's own viewer. The server sends bytes as an attachment, so the blob is re-typed. */
@Component({
  selector: 'app-pdf-viewer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (src(); as url) {
      <iframe class="frame" [src]="url" [title]="fileName()"></iframe>
    }
  `,
  styles: `
    :host { display: block; height: 100%; min-height: 420px; background: var(--surface-sunken); }
    .frame { width: 100%; height: 100%; min-height: 420px; border: 0; }
  `,
})
export class PdfViewer implements OnDestroy {
  private readonly sanitizer = inject(DomSanitizer);

  readonly blob = input.required<Blob>();
  readonly fileName = input('');

  private readonly rawUrl = signal<string | null>(null);
  protected readonly src = computed<SafeResourceUrl | null>(() => {
    const url = this.rawUrl();
    return url ? this.sanitizer.bypassSecurityTrustResourceUrl(url) : null;
  });

  constructor() {
    effect(() => {
      const blob = this.blob();
      const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
      untracked(() => this.revoke());
      this.rawUrl.set(url);
    });
  }

  ngOnDestroy(): void {
    this.revoke();
  }

  private revoke(): void {
    const url = this.rawUrl();
    if (url) URL.revokeObjectURL(url);
  }
}
