import { ChangeDetectionStrategy, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { SessionStore } from '@application/state/session.store';
import { ToastService } from '@core/feedback/toast.service';
import { Icon } from '@shared/ui/icon/icon';

type Editable = HTMLInputElement | HTMLTextAreaElement | HTMLElement;

/** What was under the pointer when the menu opened. */
interface MenuContext {
  readonly selection: string;
  readonly editable: Editable | null;
  readonly link: string | null;
  readonly cell: HTMLTableCellElement | null;
  readonly table: HTMLTableElement | null;
}

const EMPTY: MenuContext = { selection: '', editable: null, link: null, cell: null, table: null };
const EDGE = 8;

/**
 * Replaces the browser's right-click menu with an app menu: actions for the selected text, the field,
 * the link or the table cell under the pointer, plus navigation and page shortcuts.
 * Shift + right-click still opens the browser's own menu.
 */
@Component({
  selector: 'app-context-menu',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:contextmenu)': 'open($event)',
    '(document:pointerdown)': 'onOutside($event)',
    '(document:keydown.escape)': 'close()',
    '(window:resize)': 'close()',
    '(window:blur)': 'close()',
    '(document:scroll)': 'close()',
  },
  templateUrl: './context-menu.html',
  styleUrl: './context-menu.scss',
})
export class ContextMenu {
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  protected readonly session = inject(SessionStore);

  protected readonly visible = signal(false);
  protected readonly position = signal({ x: 0, y: 0 });
  protected readonly ctx = signal<MenuContext>(EMPTY);
  protected readonly fullscreen = signal(false);

  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  protected open(event: MouseEvent): void {
    if (event.shiftKey) return; // escape hatch: the browser's own menu
    const target = event.target as HTMLElement | null;
    if (!target || target.closest('[data-native-menu]')) return;
    event.preventDefault();

    const editable = target.closest<HTMLElement>('input, textarea, [contenteditable=""], [contenteditable="true"]');
    const usableEditable =
      editable && !(editable instanceof HTMLInputElement && /^(checkbox|radio|button|submit|file|range|color)$/.test(editable.type))
        ? editable
        : null;
    const anchor = target.closest<HTMLAnchorElement>('a[href]');
    const cell = target.closest<HTMLTableCellElement>('td, th');

    this.ctx.set({
      selection: usableEditable ? this.fieldSelection(usableEditable) : (window.getSelection()?.toString().trim() ?? ''),
      editable: usableEditable,
      link: anchor?.href ?? null,
      cell,
      table: cell?.closest('table') ?? null,
    });
    this.fullscreen.set(!!document.fullscreenElement);
    this.position.set({ x: event.clientX, y: event.clientY });
    this.visible.set(true);
    requestAnimationFrame(() => this.place(event.clientX, event.clientY));
  }

  protected close(): void {
    if (this.visible()) this.visible.set(false);
  }

  protected onOutside(event: PointerEvent): void {
    if (this.visible() && !this.panel()?.nativeElement.contains(event.target as Node)) this.close();
  }

  /** Keeps the menu inside the viewport; in RTL it opens to the left of the pointer. */
  private place(x: number, y: number): void {
    const el = this.panel()?.nativeElement;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const rtl = document.documentElement.dir !== 'ltr';
    let left = rtl ? x - width : x;
    if (left < EDGE) left = Math.min(x, window.innerWidth - width - EDGE);
    if (left + width > window.innerWidth - EDGE) left = Math.max(EDGE, x - width);
    let top = y;
    if (top + height > window.innerHeight - EDGE) top = Math.max(EDGE, y - height);
    this.position.set({ x: left, y: top });
    el.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }

  /** Arrow keys move between the items, like a native menu. */
  protected onKey(event: KeyboardEvent): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const items = Array.from(this.panel()?.nativeElement.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? []);
    if (!items.length) return;
    const current = items.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === 'Home' ? 0
      : event.key === 'End' ? items.length - 1
      : event.key === 'ArrowDown' ? (current + 1) % items.length
      : (current - 1 + items.length) % items.length;
    items[next].focus();
  }

  // ---- text & fields -------------------------------------------------------

  protected async copySelection(): Promise<void> {
    await this.copy(this.ctx().selection, 'تم نسخ النص');
  }

  protected cut(): void {
    this.refocus();
    document.execCommand('cut');
    this.close();
  }

  protected async paste(): Promise<void> {
    const field = this.ctx().editable;
    this.close();
    try {
      const text = await navigator.clipboard.readText();
      this.refocus(field);
      // insertText keeps the browser's undo stack and fires the input event forms listen to.
      if (!document.execCommand('insertText', false, text)) this.insertFallback(field, text);
    } catch {
      this.toast.warning('تعذّر اللصق', 'اسمح للموقع بالوصول إلى الحافظة، أو استخدم Ctrl+V');
    }
  }

  protected selectAll(): void {
    const field = this.ctx().editable;
    this.refocus(field);
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) field.select();
    else document.execCommand('selectAll');
    this.close();
  }

  private fieldSelection(field: Editable): string {
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
      try {
        if (field.selectionStart !== null && field.selectionEnd !== null) {
          return field.value.substring(field.selectionStart, field.selectionEnd);
        }
      } catch {
        // email/number inputs have no selection API: fall through to the document selection
      }
    }
    return window.getSelection()?.toString() ?? '';
  }

  private refocus(field = this.ctx().editable): void {
    field?.focus({ preventScroll: true });
  }

  private insertFallback(field: Editable | null, text: string): void {
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
    field.setRangeText(text, field.selectionStart ?? field.value.length, field.selectionEnd ?? field.value.length, 'end');
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // ---- links ---------------------------------------------------------------

  protected openLinkInTab(): void {
    const link = this.ctx().link;
    if (link) window.open(link, '_blank', 'noopener');
    this.close();
  }

  protected async copyLink(): Promise<void> {
    await this.copy(this.ctx().link ?? '', 'تم نسخ الرابط');
  }

  // ---- tables --------------------------------------------------------------

  protected async copyCell(): Promise<void> {
    await this.copy(this.clean(this.ctx().cell?.innerText), 'تم نسخ الخلية');
  }

  protected async copyRow(): Promise<void> {
    const row = this.ctx().cell?.closest('tr');
    await this.copy(row ? this.rowText(row) : '', 'تم نسخ الصف');
  }

  /** Tab-separated rows, so the table pastes straight into Excel. */
  protected async copyTable(): Promise<void> {
    const table = this.ctx().table;
    const rows = table ? Array.from(table.querySelectorAll('tr')).map((row) => this.rowText(row)) : [];
    await this.copy(rows.filter(Boolean).join('\n'), `تم نسخ الجدول (${Math.max(rows.length - 1, 0)} صف) — الصقه في Excel`);
  }

  private rowText(row: HTMLTableRowElement): string {
    return Array.from(row.cells)
      .map((cell) => this.clean(cell.innerText))
      .join('\t');
  }

  private clean(text: string | undefined): string {
    return (text ?? '').replace(/\s+/g, ' ').trim();
  }

  // ---- page ----------------------------------------------------------------

  protected back(): void {
    history.back();
    this.close();
  }

  protected forward(): void {
    history.forward();
    this.close();
  }

  protected reload(): void {
    location.reload();
  }

  protected home(): void {
    this.close();
    void this.router.navigateByUrl('/dashboard');
  }

  protected async copyPageLink(): Promise<void> {
    await this.copy(location.href, 'تم نسخ رابط الصفحة');
  }

  protected print(): void {
    this.close();
    setTimeout(() => window.print(), 50); // let the menu leave before the print snapshot
  }

  protected toggleTheme(): void {
    this.session.toggleTheme();
    this.close();
  }

  protected async toggleFullscreen(): Promise<void> {
    this.close();
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      this.toast.warning('تعذّر تبديل ملء الشاشة');
    }
  }

  protected scrollTop(): void {
    this.close();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    document.querySelector('.main, main')?.scrollTo?.({ top: 0, behavior: 'smooth' });
  }

  private async copy(text: string, done: string): Promise<void> {
    this.close();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      this.toast.success(done);
    } catch {
      this.toast.warning('تعذّر النسخ', 'استخدم Ctrl+C');
    }
  }
}
