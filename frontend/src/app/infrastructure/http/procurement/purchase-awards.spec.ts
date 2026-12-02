import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { PurchaseRequest } from '@domain/models';
import { HttpPurchaseRepository } from './purchase.repository';

/** What the server sends for a request split between two suppliers (spec 11). */
const SERVER_REQUEST = {
  id: 'p1',
  number: 'PR-2026-001',
  title: 'حساسات',
  projectId: null,
  nodeId: 'n1',
  materialId: null,
  warehouseId: 'w1',
  quantity: 10,
  unit: 'pcs',
  priority: 'normal',
  supplierId: 's1',
  unitPrice: 14,
  eta: '2026-12-10',
  revisedEta: null,
  qualityResult: null,
  correctiveAction: '',
  stages: [
    { key: 'technical-info', done: true, skipped: true, date: '2026-12-01', startDate: null, note: '' },
    { key: 'rfq-sent', done: false, skipped: false, date: null, startDate: null, note: '' },
  ],
  contacts: [{ id: 'c1', rfqNumber: 'RFQ-2026-001', supplierId: 's1', contactedAt: '2026-12-01', channel: 'email', expectedReplyDate: null, note: '', replied: true }],
  quotes: [
    { id: 'q1', supplierId: 's1', unitPrice: 10, offeredQuantity: 6, leadTimeDays: 7, shippingCost: 0, paymentTerms: '', warranty: '', validUntil: null, receivedAt: null, channel: 'email', note: '' },
  ],
  awards: [
    {
      id: 'a1', quoteId: 'q1', supplierId: 's1', quantity: 6, unitPrice: 10, poNumber: 'PO-2026-001', poDate: '2026-12-02', poNote: '',
      eta: '2026-12-10', revisedEta: '2026-12-14', etaDriftDays: 4, delayed: false, arrivedOn: null, arrivalNote: '', qualityResult: null,
      qualityDate: null, qualityNote: '', correctiveAction: '', receivedOn: null,
    },
  ],
  uncoveredQuantity: 4,
  etaRevisions: [{ id: 'e1', awardId: 'a1', previousDate: '2026-12-10', newDate: '2026-12-14', reason: 'الجمارك', changedAt: '2026-12-03T00:00:00Z' }],
  component: { code: 'ATL-1', name: 'حساس', productName: 'مشروع أ', specificationFiles: [{ id: 'f1', fileName: 'spec.pdf', size: 10 }] },
  companyName: 'شركة',
  version: 3,
};

describe('Purchase awards (spec 11)', () => {
  let repository: HttpPurchaseRepository;
  let backend: HttpTestingController;
  let request: PurchaseRequest;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    repository = TestBed.inject(HttpPurchaseRepository);
    backend = TestBed.inject(HttpTestingController);

    const read = repository.get('p1');
    backend.expectOne('/api/v1/purchases/p1').flush(SERVER_REQUEST, { headers: { ETag: '"3"' } });
    request = await read;
  });

  afterEach(() => backend.verify());

  /** Answers the one call the repository makes next, and returns what it sent. */
  const answer = (method: string, url: string) => {
    const call = backend.expectOne((r) => r.method === method && r.url === url);
    const sent = { body: call.request.body, ifMatch: call.request.headers.get('If-Match') };
    call.flush(SERVER_REQUEST, { headers: { ETag: '"4"' } });
    return sent;
  };

  it('reads the awards, the skipped stages, the RFQ numbers and the component', () => {
    expect(request.awards[0]).toMatchObject({ id: 'a1', quantity: 6, poNumber: 'PO-2026-001', revisedEta: '2026-12-14', etaDriftDays: 4 });
    expect(request.uncoveredQuantity).toBe(4);
    expect(request.stages[0]).toMatchObject({ key: 'technicalInfo', skipped: true });
    expect(request.contacts[0].rfqNumber).toBe('RFQ-2026-001');
    expect(request.quotes[0].offeredQuantity).toBe(6);
    expect(request.etaRevisions[0].reason).toBe('الجمارك');
    expect(request.component?.specificationFiles[0].fileName).toBe('spec.pdf');
    expect(request.companyName).toBe('شركة');
  });

  it('sends the whole list of awards with the request version', async () => {
    const done = repository.setAwards(request, [{ quoteId: 'q1', quantity: 6 }]);
    await Promise.resolve();
    const sent = answer('PUT', '/api/v1/purchases/p1/awards');
    expect(sent.body).toEqual({ awards: [{ quoteId: 'q1', quantity: 6 }] });
    expect(sent.ifMatch).toBe('"3"');
    await done;
  });

  it('sends each supplier step to its own award', async () => {
    const steps: [Promise<PurchaseRequest>, string, string, unknown][] = [
      [repository.setOrder(request, 'a1', '2026-12-02', 'ملاحظة'), 'PUT', '/awards/a1/order', { date: '2026-12-02', note: 'ملاحظة' }],
      [repository.setAwardEta(request, 'a1', '2026-12-10', '2026-12-14', 'الجمارك'), 'PUT', '/awards/a1/eta', { eta: '2026-12-10', revisedEta: '2026-12-14', reason: 'الجمارك' }],
      [repository.setArrival(request, 'a1', '2026-12-12', ''), 'PUT', '/awards/a1/arrival', { date: '2026-12-12', note: '' }],
      [
        repository.setAwardQuality(request, 'a1', 'failed', '2026-12-12', '', 'إرجاع'),
        'PUT',
        '/awards/a1/quality',
        { result: 'failed', date: '2026-12-12', note: '', correctiveAction: 'إرجاع' },
      ],
      [repository.receiveAward(request, 'a1', null), 'POST', '/awards/a1/receive', { date: null }],
    ];
    for (const [done, method, suffix, body] of steps) {
      await Promise.resolve();
      expect(answer(method, `/api/v1/purchases/p1${suffix}`).body).toEqual(body);
      await done;
    }
  });

  it('sends skip with a stage and the component with a new request', async () => {
    const stage = repository.setStage(request, 'rfqSent', { done: true, skip: true });
    await Promise.resolve();
    expect(answer('PUT', '/api/v1/purchases/p1/stages/rfq-sent').body).toMatchObject({ done: true, skip: true });
    await stage;

    const created = repository.create({ title: 't', quantity: 1, unit: 'pcs', priority: 'high', nodeId: 'n9', note: 'عاجل' });
    const call = backend.expectOne((r) => r.method === 'POST' && r.url === '/api/v1/purchases');
    expect(call.request.body).toMatchObject({ nodeId: 'n9', note: 'عاجل', priority: 'high' });
    call.flush(SERVER_REQUEST, { headers: { ETag: '"1"' } });
    await created;
  });

  it('lists the bought components of a project', async () => {
    const listed = repository.purchasableComponents('proj1');
    const call = backend.expectOne('/api/v1/purchases/purchasable-components?projectId=proj1');
    call.flush([{ nodeId: 'n1', code: 'A', name: 'ب', productName: 'م', lotSize: 3, unit: 'pcs', specificationFiles: 0, requestId: null }]);
    expect((await listed)[0].lotSize).toBe(3);
  });
});
