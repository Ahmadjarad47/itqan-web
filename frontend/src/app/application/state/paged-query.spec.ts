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
});
