import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { HttpBomNodeRepository } from './bom-node.repository';

const node = (over: object) => ({
  id: 'n1',
  parentId: null,
  code: 'RADP-A102',
  name: 'رادار',
  discipline: 'mechanical',
  ownerId: null,
  quantity: 1,
  unit: 'pcs',
  decision: null,
  purchaseUnitPrice: null,
  version: 3,
  ...over,
});

describe('HttpBomNodeRepository versions on nodes (part 19)', () => {
  let repository: HttpBomNodeRepository;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    repository = TestBed.inject(HttpBomNodeRepository);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('carries variability, active version count and the current version on tree nodes', async () => {
    const result = repository.forProject('p1');
    backend.expectOne('/api/v1/projects/p1/tree').flush({
      projectId: 'p1',
      nodes: [node({}), node({ id: 'n2', parentId: 'n1', variability: 'variable', activeVersionCount: 3, currentVersionCode: 'RADP-1_v2' })],
    });
    const [root, child] = await result;
    expect(root).toMatchObject({ variability: null, activeVersionCount: 0, currentVersionId: null, currentVersionCode: null });
    expect(child).toMatchObject({ variability: 'variable', activeVersionCount: 3, currentVersionCode: 'RADP-1_v2' });
  });

  it('carries the current version id and code on one component', async () => {
    const result = repository.get('n2');
    backend.expectOne('/api/v1/nodes/n2').flush(node({ id: 'n2', variability: 'variable', activeVersionCount: 2, currentVersionId: 'v2', currentVersionCode: 'X_v2' }));
    expect(await result).toMatchObject({ variability: 'variable', activeVersionCount: 2, currentVersionId: 'v2', currentVersionCode: 'X_v2' });
  });
});
