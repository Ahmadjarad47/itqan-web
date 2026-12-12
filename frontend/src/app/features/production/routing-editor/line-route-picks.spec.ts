import { LineStation, StationOperation } from '@domain/models';

const op = (id: string, name: string, workstationId: string): StationOperation => ({
  id, name, workstationId, workstationCode: '', workstationName: '', order: 1, setupMinutes: 15, runMinutesPerUnit: 30, version: 1,
});
import { addedCount, linePicks, moveStation } from './line-route-picks';

const STATIONS: LineStation[] = [
  {
    id: 'w1', code: 'WS-1', name: 'مخرطة', hourlyRate: 40,
    operations: [
      op('a', 'خشنة', 'w1'),
      op('b', 'ناعمة', 'w1'),
      op('c', 'قص', 'w1'),
    ],
  },
  { id: 'w2', code: 'WS-2', name: 'فريزة', hourlyRate: 55, operations: [op('d', 'تفريز', 'w2')] },
  { id: 'w3', code: 'WS-3', name: 'مثقب', hourlyRate: 30, operations: [] },
];

describe('Building a route from a line: what is sent (part 21)', () => {
  it('sends the kept stations in screen order with their ticked operations in the station order', () => {
    const picks = linePicks(STATIONS, new Set(['w2']), new Map([['w1', new Set(['c', 'a'])]]));

    expect(picks).toEqual([
      { workstationId: 'w1', operationIds: ['a', 'c'] },
      { workstationId: 'w3', operationIds: [] },
    ]);
  });

  it('counts one operation for a station with nothing ticked (S4)', () => {
    const picks = linePicks(STATIONS, new Set(), new Map([['w1', new Set(['a', 'b'])]]));

    expect(addedCount(picks)).toBe(2 + 1 + 1);
    expect(addedCount([])).toBe(0);
  });

  it('ignores a ticked id that is not one of the station operations', () => {
    const picks = linePicks(STATIONS, new Set(['w1', 'w3']), new Map([['w2', new Set(['zzz'])]]));

    expect(picks).toEqual([{ workstationId: 'w2', operationIds: [] }]);
  });

  it('moves a station one place and stays put at the ends', () => {
    expect(moveStation(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    expect(moveStation(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
    expect(moveStation(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
  });
});
