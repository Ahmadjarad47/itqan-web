import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { HttpStockMovementRepository } from './stock-movement.repository';

describe('HttpStockMovementRepository.adjust', () => {
  let repository: HttpStockMovementRepository;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    repository = TestBed.inject(HttpStockMovementRepository);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('posts the counted quantity to the adjustments endpoint and maps the posted movements', async () => {
    const call = repository.adjust({ materialId: 'm1', warehouseId: 'w1', shelfId: null, countedQuantity: 18, date: '2026-11-18', reference: 'جرد شهري' });
    const request = backend.expectOne('/api/v1/stock/adjustments');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ materialId: 'm1', warehouseId: 'w1', shelfId: null, countedQuantity: 18, date: '2026-11-18', reference: 'جرد شهري' });
    request.flush({
      materialId: 'm1',
      stock: 18,
      unitCost: 2.5,
      movements: [
        {
          id: 'mv1',
          materialId: 'm1',
          type: 'adjustment',
          quantity: -2,
          date: '2026-11-18',
          at: '2026-11-18T08:00:00Z',
          warehouseId: 'w1',
          shelfId: null,
          unitCost: 2.5,
          sellPrice: null,
          source: null,
          documentNo: '',
          reference: 'جرد شهري',
          expiryDate: null,
          transferId: null,
          requisitionId: null,
          supplierId: null,
          purchaseId: null,
        },
      ],
    });
    const posted = await call;
    expect(posted.stock).toBe(18);
    expect(posted.movements[0]).toMatchObject({ type: 'adjustment', quantity: -2 });
  });
});
