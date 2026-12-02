import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { HttpLineRepository } from './line.repository';
import { HttpOperationRepository } from './operation.repository';
import { HttpWorkstationRepository } from './workstation.repository';

/** Lets the repository's own awaits (reading the current copy or the version first) run before the next request is looked for. */
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const STATION = {
  id: 'w1',
  code: 'WS-1',
  name: 'مخرطة',
  hourlyRate: 60,
  departmentId: 'd1',
  lineId: 'l1',
  rates: [
    { id: 'r2', rate: 60, effectiveFrom: '2026-12-01', inForce: true },
    { id: 'r1', rate: 45, effectiveFrom: '2000-01-01', inForce: false },
  ],
  version: 4,
};

const OPERATION = {
  id: 'o1',
  nodeId: 'n1',
  sequence: 10,
  name: 'عملية',
  description: '',
  location: 'internal',
  workstationId: 'w1',
  departmentId: null,
  companyHourlyRate: 0,
  costMode: 'hourly',
  lumpUnitCost: 0,
  machineHourlyRate: 45,
  workerHourlyRate: 8,
  groupId: null,
  subcontractor: '',
  externalUnitCost: 0,
  earliestStart: '2026-12-01',
  latestFinish: '2026-12-03',
  plannedHours: 8,
  actualHours: 0,
  setupMinutes: 15,
  runMinutesPerUnit: 30,
  instructions: '',
  inputs: [],
  consumables: [],
  consumablesPosted: false,
  progressMode: 'percent',
  progressPercent: 0,
  completedQuantity: 0,
  completed: false,
  actualFinish: null,
  onTime: true,
  delayReason: '',
  qcStatus: 'pending',
  qcNote: '',
  reworkSequence: null,
  version: 2,
};

describe('Production lines, station prices and operation prices (spec 12)', () => {
  let backend: HttpTestingController;
  let stations: HttpWorkstationRepository;
  let operations: HttpOperationRepository;
  let lines: HttpLineRepository;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    backend = TestBed.inject(HttpTestingController);
    stations = TestBed.inject(HttpWorkstationRepository);
    operations = TestBed.inject(HttpOperationRepository);
    lines = TestBed.inject(HttpLineRepository);
  });

  afterEach(() => backend.verify());

  it('reads a station with its line and price history', async () => {
    const read = stations.get('w1');
    backend.expectOne('/api/v1/workstations/w1').flush(STATION);
    const station = await read;

    expect(station.lineId).toBe('l1');
    expect(station.hourlyRate).toBe(60);
    expect(station.rates.map((r) => r.id)).toEqual(['r2', 'r1']);
    expect(station.rates[0].inForce).toBe(true);
  });

  it('sends the first price only when a station is created, and never with an edit', async () => {
    const created = stations.create({ code: 'WS-2', name: 'منشار', departmentId: 'd1', lineId: null, hourlyRate: 18 });
    const post = backend.expectOne((r) => r.method === 'POST' && r.url === '/api/v1/workstations');
    expect(post.request.body).toEqual({ code: 'WS-2', name: 'منشار', hourlyRate: 18, departmentId: 'd1', lineId: null });
    post.flush({ ...STATION, id: 'w2', lineId: null });
    const station = await created;

    const edited = stations.update({ ...station, name: 'منشار شريطي', lineId: 'l1' });
    await tick(); // the version is read first
    const put = backend.expectOne((r) => r.method === 'PUT' && r.url === '/api/v1/workstations/w2');
    expect(put.request.body).toEqual({ code: 'WS-1', name: 'منشار شريطي', departmentId: 'd1', lineId: 'l1' });
    expect(put.request.body).not.toHaveProperty('hourlyRate');
    put.flush(STATION);
    await edited;
  });

  it('adds and removes a price with the station version', async () => {
    const read = stations.get('w1');
    backend.expectOne('/api/v1/workstations/w1').flush(STATION);
    const station = await read;

    const added = stations.addRate(station, 70, '2027-01-01');
    await tick();
    const post = backend.expectOne('/api/v1/workstations/w1/rates');
    expect(post.request.body).toEqual({ rate: 70, effectiveFrom: '2027-01-01' });
    expect(post.request.headers.get('If-Match')).toBe('"4"');
    post.flush({ ...STATION, version: 5 });
    await added;

    const removed = stations.removeRate({ ...station, version: 5 }, 'r3');
    await tick();
    const del = backend.expectOne('/api/v1/workstations/w1/rates/r3');
    expect(del.request.method).toBe('DELETE');
    expect(del.request.headers.get('If-Match')).toBe('"5"');
    del.flush(STATION);
    await removed;
  });

  it('keeps the operation prices and the group it is in', async () => {
    const read = operations.get('o1');
    backend.expectOne('/api/v1/operations/o1').flush({ ...OPERATION, groupId: 'g1' });
    const operation = await read;

    expect(operation).toMatchObject({ costMode: 'hourly', machineHourlyRate: 45, workerHourlyRate: 8, groupId: 'g1' });
  });

  it('sends the cost mode and prices, and lets the server copy the new station price (L4)', async () => {
    const read = operations.get('o1');
    backend.expectOne('/api/v1/operations/o1').flush(OPERATION);
    const operation = await read;

    // Same station: the operation's own machine price goes back as it is (L5).
    const same = operations.updateFields(operation, { workerHourlyRate: 10 });
    backend.expectOne('/api/v1/operations/o1').flush(OPERATION); // the current copy
    await tick();
    const putSame = backend.expectOne((r) => r.method === 'PUT' && r.url === '/api/v1/operations/o1');
    expect(putSame.request.body).toMatchObject({ costMode: 'hourly', machineHourlyRate: 45, workerHourlyRate: 10, lumpUnitCost: null });
    putSame.flush(OPERATION);
    await same;

    // Another station without a price of our own: no machine price is sent, so the server takes the station's price of today.
    const other = operations.updateFields(operation, { workstationId: 'w2' });
    backend.expectOne('/api/v1/operations/o1').flush(OPERATION);
    await tick();
    const putOther = backend.expectOne((r) => r.method === 'PUT' && r.url === '/api/v1/operations/o1');
    expect(putOther.request.body).toMatchObject({ workstationId: 'w2', machineHourlyRate: null });
    putOther.flush({ ...OPERATION, workstationId: 'w2', machineHourlyRate: 90 });
    await other;

    // A lump sum goes as its own field.
    const lump = operations.updateFields(operation, { costMode: 'lump', lumpUnitCost: 75 });
    backend.expectOne('/api/v1/operations/o1').flush(OPERATION);
    await tick();
    const putLump = backend.expectOne((r) => r.method === 'PUT' && r.url === '/api/v1/operations/o1');
    expect(putLump.request.body).toMatchObject({ costMode: 'lump', lumpUnitCost: 75 });
    putLump.flush({ ...OPERATION, costMode: 'lump', lumpUnitCost: 75 });
    await lump;
  });

  it('reads a route with its groups and manages them with their own versions', async () => {
    const route = operations.route('n1');
    backend.expectOne('/api/v1/nodes/n1/operations').flush({
      operations: [OPERATION],
      groups: [{ id: 'g1', nodeId: 'n1', unitCost: 60, operationIds: ['o1', 'o2'], startDate: '2026-12-01', finishDate: '2026-12-05', version: 3 }],
    });
    const { operations: ops, groups } = await route;
    expect(ops).toHaveLength(1);
    expect(groups[0]).toMatchObject({ id: 'g1', unitCost: 60, operationIds: ['o1', 'o2'], version: 3 });

    const created = operations.createGroup('n1', ['o1', 'o2'], 60);
    const post = backend.expectOne('/api/v1/nodes/n1/operation-groups');
    expect(post.request.body).toEqual({ operationIds: ['o1', 'o2'], unitCost: 60 });
    post.flush({ ...groups[0], version: 1 });
    await created;

    const repriced = operations.updateGroup(groups[0], 70);
    const put = backend.expectOne('/api/v1/operation-groups/g1');
    expect(put.request.body).toEqual({ unitCost: 70 });
    expect(put.request.headers.get('If-Match')).toBe('"3"');
    put.flush({ ...groups[0], unitCost: 70, version: 4 });
    await repriced;

    const dissolved = operations.deleteGroup(groups[0]);
    const del = backend.expectOne('/api/v1/operation-groups/g1');
    expect(del.request.method).toBe('DELETE');
    del.flush(null);
    await dissolved;
  });

  it('lists, creates and edits production lines', async () => {
    const all = lines.getAll();
    backend.expectOne((r) => r.url.startsWith('/api/v1/production/lines')).flush([{ id: 'l1', code: 'LINE-HEAVY', name: 'خط التجميع الثقيل', workstationCount: 2, version: 1 }]);
    const [line] = await all;
    expect(line).toMatchObject({ code: 'LINE-HEAVY', workstationCount: 2 });

    const created = lines.create({ code: 'LINE-2', name: 'خط ثاني' });
    const post = backend.expectOne((r) => r.method === 'POST' && r.url === '/api/v1/production/lines');
    expect(post.request.body).toEqual({ code: 'LINE-2', name: 'خط ثاني' });
    post.flush({ id: 'l2', code: 'LINE-2', name: 'خط ثاني', version: 1 });
    await created;
  });
});
