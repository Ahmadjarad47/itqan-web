import { computed, signal } from '@angular/core';

/** One page of a list the server filters, sorts and pages. */
export interface Page<T> {
  readonly items: readonly T[];
  readonly page: number;
  readonly pageSize: number;
  /** How many records match the filter, on every page together. */
  readonly total: number;
}

const SEARCH_PAUSE_MS = 250;

/**
 * A screen's view of a long list: the filter and page number it shows, and that page as the server answers it.
 * The screen never holds more than one page, so searching, filtering and counting are the server's work.
 */
export class PagedQuery<F extends object, T> {
  private readonly state = signal<Page<T> | undefined>(undefined);
  private readonly filterState;
  private readonly pageState = signal(1);
  private ticket = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly filter;
  readonly page = this.pageState.asReadonly();
  /** True while the rows held answer another page or filter than the one asked for: they are not shown. */
  private readonly outdated = signal(false);
  private shown: { readonly filter: unknown; readonly page: number } | undefined;
  readonly items = computed<readonly T[]>(() => (this.outdated() ? [] : (this.state()?.items ?? [])));
  /** A page that is not on screen yet is being read (reading the shown one again does not count). */
  readonly waiting = computed(() => this.loading() && (this.outdated() || this.state() === undefined));
  readonly total = computed(() => this.state()?.total ?? 0);
  readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize)));
  /** False until the asked page is answered: an empty list is not yet "nothing matches". */
  readonly answered = computed(() => this.state() !== undefined && !this.outdated());

  constructor(
    initial: F,
    readonly pageSize: number,
    private readonly fetch: (filter: F, page: number, pageSize: number) => Promise<Page<T>>,
  ) {
    this.filterState = signal<F>(initial);
    this.filter = this.filterState.asReadonly();
  }

  /** Changes the filter and starts again from the first page. `debounce` for typed text. */
  patch(change: Partial<F>, options: { debounce?: boolean } = {}): void {
    this.filterState.update((current) => ({ ...current, ...change }));
    this.pageState.set(1);
    clearTimeout(this.timer);
    if (options.debounce) this.timer = setTimeout(() => void this.reload(), SEARCH_PAUSE_MS);
    else void this.reload();
  }

  /** Takes the filter without reading, for a table that is not shown right now. */
  patchQuietly(change: Partial<F>): void {
    clearTimeout(this.timer);
    this.ticket++;
    this.loading.set(false);
    this.filterState.update((current) => ({ ...current, ...change }));
    this.pageState.set(1);
  }

  goTo(page: number): void {
    const wanted = Math.min(Math.max(1, page), this.pages());
    if (wanted === this.pageState()) return;
    this.pageState.set(wanted);
    void this.reload();
  }

  /** Reads the current page again (after a change on the server). */
  async reload(): Promise<void> {
    const ticket = ++this.ticket;
    const filter = this.filterState();
    const page = this.pageState();
    if (this.shown && (this.shown.filter !== filter || this.shown.page !== page)) this.outdated.set(true);
    this.loading.set(true);
    try {
      const result = await this.fetch(filter, page, this.pageSize);
      if (ticket !== this.ticket) return;
      this.shown = { filter, page };
      this.outdated.set(false);
      this.state.set(result);
      this.error.set(null);
      // Records were removed and this page no longer exists: show the last one instead of an empty table.
      const last = Math.max(1, Math.ceil(result.total / this.pageSize));
      if (this.pageState() > last) {
        this.pageState.set(last);
        await this.reload();
      }
    } catch (error) {
      if (ticket !== this.ticket) return;
      this.error.set(error instanceof Error ? error.message : 'تعذّر تحميل القائمة.');
    } finally {
      if (ticket === this.ticket) this.loading.set(false);
    }
  }

  /** The screen is closing: drop a pending search and any reply on its way. */
  destroy(): void {
    clearTimeout(this.timer);
    this.ticket++;
  }
}
