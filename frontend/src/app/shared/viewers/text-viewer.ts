import { ChangeDetectionStrategy, Component, computed, effect, input, signal } from '@angular/core';
import { fileExtension } from '@domain/models';

/** Plain text in a `<pre>`; CSV files are shown as a simple table. */
@Component({
  selector: 'app-text-viewer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './viewer.scss',
  template: `
    <div class="stage scroll">
      @if (rows(); as table) {
        <table class="table">
          @for (row of table; track $index; let first = $first) {
            <tr>
              @for (cell of row; track $index) {
                @if (first) {
                  <th>{{ cell }}</th>
                } @else {
                  <td>{{ cell }}</td>
                }
              }
            </tr>
          }
        </table>
      } @else {
        <pre dir="auto">{{ text() }}</pre>
      }
    </div>
  `,
  styles: `
    .scroll { overflow: auto; padding: 12px; background: var(--surface); }
    pre { margin: 0; white-space: pre-wrap; word-break: break-word; font-family: ui-monospace, Consolas, monospace; font-size: 13px; color: var(--text); }
    table { border-collapse: collapse; font-size: 13px; }
    th, td { border: 1px solid var(--border); padding: 4px 8px; text-align: start; white-space: pre; }
    th { background: var(--surface-sunken); }
  `,
})
export class TextViewer {
  readonly blob = input.required<Blob>();
  readonly fileName = input('');

  protected readonly text = signal('');
  protected readonly rows = computed(() =>
    fileExtension(this.fileName()) === 'csv' ? parseCsv(this.text()) : null,
  );

  constructor() {
    effect((onCleanup) => {
      let live = true;
      onCleanup(() => (live = false));
      this.blob()
        .text()
        .then((t) => {
          if (live) this.text.set(t);
        });
    });
  }
}

/** Minimal RFC 4180 parser: quoted cells, doubled quotes, comma or semicolon separator. */
export function parseCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const sep = firstLine.split(';').length > firstLine.split(',').length ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}
