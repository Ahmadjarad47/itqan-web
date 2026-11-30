import { Page, PagedQuery } from './paged-query';

interface Filter {
  readonly q: string;
}

describe('PagedQuery', () => {
  const page = (items: string[], number: number, total: number): Page<string> => ({ items, page: number, pageSize: 2, total });
  let calls: { filter: Filter; page: number }[];
  let answers: Array<(p: Page<string>) => void>;
  let query: PagedQuery<Filter, string>;

  beforeEach(() => {
    vi.useFakeTimers();
    calls = [];
    answers = [];
    query = new PagedQuery<Filter, string>({ q: '' }, 2, (filter, number) => {
      calls.push({ filter, page: number });
      return new Promise((resolve) => answers.push(resolve));
    });
  });

  afterEach(() => vi.useRealTimers());

  const settle = () => vi.advanceTimersByTimeAsync(0);

  it('reads one page and knows how many pages there are', async () => {
    void query.reload();
    answers[0](page(['a', 'b'], 1, 5));
    await settle();

    expect(query.items()).toEqual(['a', 'b']);
    expect([query.total(), query.pages()]).toEqual([5, 3]);
    expect(query.loading()).toBe(false);
  });

  it('asks the server again for another page and stays inside the range', async () => {
    void query.reload();
    answers[0](page(['a', 'b'], 1, 5));
    await settle();

    query.goTo(99);

    expect(calls.at(-1)).toEqual({ filter: { q: '' }, page: 3 });
  });

  it('waits for typing to pause, then searches from the first page', async () => {
    void query.reload();
    answers[0](page(['a', 'b'], 1, 9));
    await settle();
    query.goTo(2);

    query.patch({ q: 'x' }, { debounce: true });
    query.patch({ q: 'xy' }, { debounce: true });
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(300);

    expect(calls.at(-1)).toEqual({ filter: { q: 'xy' }, page: 1 });
    expect(calls).toHaveLength(3);
  });

  it('drops a reply that arrives after a newer question', async () => {
    void query.reload();
    query.patch({ q: 'new' });
    answers[1](page(['new'], 1, 1));
    await settle();
    answers[0](page(['old'], 1, 1));
    await settle();

    expect(query.items()).toEqual(['new']);
  });

  it('goes back to the last page when records disappear from under it', async () => {
    void query.reload();
    answers[0](page(['a', 'b'], 1, 4));
    await settle();
    query.goTo(2);
    answers[1](page([], 2, 2));
    await settle();

    expect(calls.at(-1)?.page).toBe(1);
  });

  it('does not leave the old rows under a new page or filter while the answer is on its way', async () => {
    void query.reload();
    answers[0](page(['a', 'b'], 1, 5));
    await settle();

    query.goTo(2);

    expect(query.items()).toEqual([]);
    expect([query.waiting(), query.answered()]).toEqual([true, false]);
    expect([query.page(), query.total()]).toEqual([2, 5]); // the way to the other pages stays
    answers[1](page(['c', 'd'], 2, 5));
    await settle();
    expect(query.items()).toEqual(['c', 'd']);
    expect(query.waiting()).toBe(false);

    query.patch({ q: 'z' });
    expect(query.items()).toEqual([]);
  });

  it('keeps the rows on screen while the same page is read again', async () => {
    void query.reload();
    answers[0](page(['a', 'b'], 1, 5));
    await settle();

    void query.reload();

    expect(query.items()).toEqual(['a', 'b']);
    expect(query.waiting()).toBe(false);
  });

  it('shows no rows of another page when the new one cannot be read', async () => {
    let fail = false;
    const failing = new PagedQuery<Filter, string>({ q: '' }, 2, async (_filter, number) => {
      if (fail) throw new Error('no answer');
      return page(['a', 'b'], number, 5);
    });
    await failing.reload();
    fail = true;

    failing.goTo(2);
    await settle();

    expect(failing.items()).toEqual([]);
    expect([failing.waiting(), failing.error()]).toEqual([false, 'no answer']);
  });
});
