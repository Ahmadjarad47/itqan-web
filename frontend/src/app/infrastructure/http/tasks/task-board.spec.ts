import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { HttpTaskRepository } from './task.repository';

const dto = { id: 't1', number: 'TSK-1', kind: 'custom', status: 'completed', departmentId: 'd', assigneeId: 'e', startDate: '2026-11-01', endDate: '2026-11-02', version: 4 };

describe('HttpTaskRepository lists', () => {
  let repository: HttpTaskRepository;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    repository = TestBed.inject(HttpTaskRepository);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  const next = () => {
    const request = backend.expectOne(() => true);
    const [path, query = ''] = request.request.urlWithParams.split('?');
    return { request, path, query: Object.fromEntries(new URLSearchParams(query)) };
  };

  it('asks for each tab of the board in full, with the counts', async () => {
    const tabs = [
      ['all', { archived: 'false' }],
      ['rejected', { archived: 'false', status: 'rejected' }],
      ['archived', { archived: 'true' }],
    ] as const;
    for (const [tab, words] of tabs) {
      const result = repository.searchManaged(tab, 2, 25);
      const { request, path, query } = next();
      expect(path).toBe('/api/v1/tasks');
      expect(query).toEqual({ view: 'full', page: '2', pageSize: '25', ...words });
      request.flush({ counts: { all: 9 }, page: { items: [dto], page: 2, pageSize: 25, total: 26 } });
      const page = await result;
      expect(page.counts.all).toBe(9);
      expect(page.total).toBe(26);
      expect(page.items[0].version).toBe(4);
    }
  });

  it('reads the open tasks apart from the completed pages', async () => {
    const open = repository.mineOpen();
    const first = next();
    expect(first.query).toEqual({ view: 'full', open: 'true' });
    first.request.flush([]);
    await open;

    const completed = repository.mineCompleted(3, 10);
    const second = next();
    expect(second.path).toBe('/api/v1/tasks/mine/completed');
    expect(second.query).toEqual({ page: '3', pageSize: '10' });
    second.request.flush({ items: [dto], page: 3, pageSize: 10, total: 21 });
    expect((await completed).items[0].number).toBe('TSK-1');
  });
});
