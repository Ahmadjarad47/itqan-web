import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { HttpLineRepository } from './line.repository';
import { HttpOperationRepository } from './operation.repository';
import { HttpStationOperationRepository } from './station-operation.repository';

/** Lets the repository's own awaits (reading the version first) run before the next request is looked for. */
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const ROW = {
  id: 's1',
  workstationId: 'w1',
  workstationCode: 'ST-FORM',
  workstationName: 'محطة التشكيل',
  order: 1,
  name: 'القطع بالليزر',
  setupMinutes: 15,
  runMinutesPerUnit: 30,
  version: 4,
};

describe('Station operations and building a route from a line (part 21)', () => {
  let backend: HttpTestingController;
  let rows: HttpStationOperationRepository;
  let operations: HttpOperationRepository;
  let lines: HttpLineRepository;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    backend = TestBed.inject(HttpTestingController);
    rows = TestBed.inject(HttpStationOperationRepository);
    operations = TestBed.inject(HttpOperationRepository);
    lines = TestBed.inject(HttpLineRepository);
  });

  afterEach(() => backend.verify());

  it('reads one row with its station', async () => {
    const read = rows.get('s1');
    backend.expectOne('/api/v1/station-operations/s1').flush(ROW);

    expect(await read).toEqual(ROW);
  });

  it('adds a row to a station', async () => {
    const created = rows.create({ workstationId: 'w1', name: 'القطع بالبلازما', setupMinutes: 10, runMinutesPerUnit: 5 });
    const post = backend.expectOne((r) => r.method === 'POST' && r.url === '/api/v1/station-operations');
    expect(post.request.body).toEqual({ workstationId: 'w1', name: 'القطع بالبلازما', setupMinutes: 10, runMinutesPerUnit: 5 });
    post.flush({ ...ROW, id: 's2', order: 2, name: 'القطع بالبلازما' });

    expect((await created).order).toBe(2);
  });

  it('edits, moves and deletes a row with its own version', async () => {
    const edited = rows.update({ ...ROW, name: 'قص ليزر', setupMinutes: 5 });
    await tick();
    const put = backend.expectOne((r) => r.method === 'PUT' && r.url === '/api/v1/station-operations/s1');
    expect(put.request.headers.get('If-Match')).toBe('"4"');
    expect(put.request.body).toEqual({ workstationId: 'w1', name: 'قص ليزر', setupMinutes: 5, runMinutesPerUnit: 30 });
    put.flush({ ...ROW, version: 5 });
    await edited;

    const moved = rows.move({ ...ROW, version: 5 }, -1);
    await tick();
    const move = backend.expectOne('/api/v1/station-operations/s1/move');
    expect(move.request.body).toEqual({ step: -1 });
    expect(move.request.headers.get('If-Match')).toBe('"5"');
    move.flush({ ...ROW, version: 6 });
    await moved;

    const removed = rows.delete({ ...ROW, version: 6 });
    await tick();
    const del = backend.expectOne('/api/v1/station-operations/s1');
    expect(del.request.method).toBe('DELETE');
    del.flush(null);
    await removed;
  });

  it('reads the stations of a line with their operations', async () => {
    const read = lines.stations('l1');
    backend.expectOne('/api/v1/production/lines/l1/stations').flush([
      { id: 'w1', code: 'ST-FORM', name: 'محطة التشكيل', hourlyRate: 0, operations: [ROW] },
      { id: 'w2', code: 'WS-2', name: 'مثقب', hourlyRate: 30, operations: [] },
    ]);
    const result = await read;

    expect(result.map((s) => s.id)).toEqual(['w1', 'w2']);
    expect(result[0].operations[0]).toEqual(ROW);
    expect(result[1].operations).toEqual([]);
  });

  it('posts the picks to the route and reads back the operations added', async () => {
    const added = operations.addFromLine('n1', 'l1', [
      { workstationId: 'w2', operationIds: [] },
      { workstationId: 'w1', operationIds: ['s1'] },
    ]);
    const post = backend.expectOne((r) => r.method === 'POST' && r.url === '/api/v1/nodes/n1/operations/from-line');
    expect(post.request.body).toEqual({
      lineId: 'l1',
      stations: [
        { workstationId: 'w2', operationIds: [] },
        { workstationId: 'w1', operationIds: ['s1'] },
      ],
    });
    post.flush([
      { id: 'o1', nodeId: 'n1', sequence: 10, name: 'مثقب', location: 'internal', workstationId: 'w2', inputs: [], consumables: [], version: 1 },
      { id: 'o2', nodeId: 'n1', sequence: 20, name: 'القطع بالليزر', location: 'internal', workstationId: 'w1', inputs: [], consumables: [], version: 1 },
    ]);

    expect((await added).map((o) => [o.sequence, o.name, o.workstationId])).toEqual([
      [10, 'مثقب', 'w2'],
      [20, 'القطع بالليزر', 'w1'],
    ]);
  });
});
