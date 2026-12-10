import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { HttpProjectRepository } from './project.repository';

const dto = (over: object) => ({
  id: 'p1',
  code: 'RADP-A102',
  name: 'رادار',
  customer: 'ع',
  programId: null,
  productionQuantity: 2,
  dueDate: '2027-01-01',
  status: 'active',
  rootNodeId: 'n1',
  createdAt: '2026-12-01T00:00:00Z',
  version: 1,
  ...over,
});

describe('HttpProjectRepository production copies (part 19)', () => {
  let repository: HttpProjectRepository;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    repository = TestBed.inject(HttpProjectRepository);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('loads templates and production copies together, so pages that read every project still see them', async () => {
    const all = repository.getAll();
    const templates = backend.expectOne((r) => r.urlWithParams.startsWith('/api/v1/projects?kind=template'));
    const copies = backend.expectOne((r) => r.urlWithParams.startsWith('/api/v1/projects?kind=production'));
    expect(templates.request.urlWithParams).toBe('/api/v1/projects?kind=template&page=1&pageSize=200');
    templates.flush({ items: [dto({ id: 'p1' })], page: 1, pageSize: 200, total: 1, hasNextPage: false });
    copies.flush({
      items: [dto({ id: 'p2', code: 'PRD1-A102', kind: 'production', sourceProjectId: 'p1', sourceCode: 'RADP-A102', copyNumber: 2 })],
      page: 1,
      pageSize: 200,
      total: 1,
      hasNextPage: false,
    });
    const projects = await all;
    expect(projects.map((p) => p.id)).toEqual(['p1', 'p2']);
    // A response from before the kind existed is a template.
    expect(projects[0]).toMatchObject({ kind: 'template', sourceProjectId: null, sourceCode: null, copyNumber: null });
    expect(projects[1]).toMatchObject({ kind: 'production', sourceProjectId: 'p1', sourceCode: 'RADP-A102', copyNumber: 2 });
  });

  it('maps kind, source and copy number on one project', async () => {
    const result = repository.get('p2');
    backend.expectOne('/api/v1/projects/p2').flush(dto({ id: 'p2', kind: 'production', sourceProjectId: 'p1', sourceCode: 'RADP-A102', copyNumber: 1 }));
    expect(await result).toMatchObject({ kind: 'production', sourceCode: 'RADP-A102', copyNumber: 1 });
  });

  it('asks for the cards of one kind', async () => {
    const result = repository.cards({ program: '', kind: 'production' }, 1, 12);
    const request = backend.expectOne(() => true);
    expect(Object.fromEntries(new URLSearchParams(request.request.urlWithParams.split('?')[1]))).toEqual({ kind: 'production', page: '1', pageSize: '12' });
    request.flush({ counts: { all: 0, withoutProgram: 0, programs: [] }, page: { items: [], page: 1, pageSize: 12, total: 0 } });
    await result;
  });

  it('previews a copy with the typed code and fills what the answer leaves out', async () => {
    const result = repository.previewProductionCopy('p1', 'PRD1-A102');
    const get = backend.expectOne((r) => r.url === '/api/v1/projects/p1/production-copy/preview');
    expect(get.request.method).toBe('GET');
    expect(get.request.params.get('code')).toBe('PRD1-A102');
    get.flush({ nodeCount: 12, variableCount: 3, versionCount: 7, prefix: 'PRD1', conflicts: ['PRD1-4.3.4'] });
    const preview = await result;
    expect(preview).toMatchObject({ nodeCount: 12, variableCount: 3, versionCount: 7, impactCount: 0, fileCount: 0, fileBytes: 0, operationCount: 0, prefix: 'PRD1' });
    expect(preview.conflicts).toEqual(['PRD1-4.3.4']);
  });

  it('creates the copy with the typed code, name, quantity and due date', async () => {
    const result = repository.createProductionCopy('p1', { code: 'PRD1-A102', name: 'رادار — إنتاج 1', productionQuantity: 5, dueDate: '2027-03-01' });
    const post = backend.expectOne('/api/v1/projects/p1/production-copies');
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({ code: 'PRD1-A102', name: 'رادار — إنتاج 1', productionQuantity: 5, dueDate: '2027-03-01' });
    post.flush({ id: 'p9', code: 'PRD1-A102', copyNumber: 1, nodeCount: 12, variableCount: 3, versionCount: 7, fileCount: 2, operationCount: 4 });
    expect(await result).toMatchObject({ id: 'p9', copyNumber: 1, nodeCount: 12, variableCount: 3 });
  });
});
