import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { HttpProjectRepository } from './project.repository';

describe('HttpProjectRepository cards', () => {
  let repository: HttpProjectRepository;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    repository = TestBed.inject(HttpProjectRepository);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('asks for all projects, one program, or those under none, and keeps the counts next to the page', async () => {
    const cases = [
      ['', {}],
      ['p1', { programId: 'p1' }],
      ['none', { withoutProgram: 'true' }],
    ] as const;
    for (const [program, words] of cases) {
      const result = repository.cards({ program }, 2, 12);
      const request = backend.expectOne(() => true);
      const [path, query] = request.request.urlWithParams.split('?');
      expect(path).toBe('/api/v1/projects/cards');
      expect(Object.fromEntries(new URLSearchParams(query))).toEqual({ ...words, page: '2', pageSize: '12' });
      request.flush({ counts: { all: 503, withoutProgram: 3, programs: [] }, page: { items: [], page: 2, pageSize: 12, total: 503 } });
      const page = await result;
      expect(page.total).toBe(503);
      expect(page.counts.all).toBe(503);
    }
  });
});
