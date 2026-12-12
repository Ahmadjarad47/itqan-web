import { StationOperation } from '@domain/models';
import { filterStationOperations } from './station-operations-tab';

const row = (id: string, workstationId: string, name: string, workstationName: string): StationOperation => ({
  id, workstationId, workstationCode: workstationId.toUpperCase(), workstationName, order: 1, name, setupMinutes: 15, runMinutesPerUnit: 30, version: 1,
});

const ROWS = [row('1', 'st-form', 'القطع بالليزر', 'محطة التشكيل'), row('2', 'st-form', 'لحام الأرغون (TIG)', 'محطة التشكيل'), row('3', 'st-heat', 'التقسية بالزيت', 'محطة المعالجة الحرارية')];

describe('The station operations table (part 21)', () => {
  it('narrows to one station', () => {
    expect(filterStationOperations(ROWS, 'st-heat', '').map((r) => r.id)).toEqual(['3']);
    expect(filterStationOperations(ROWS, '', '').length).toBe(3);
  });

  it('searches the operation name, the station name and its code', () => {
    expect(filterStationOperations(ROWS, '', 'tig').map((r) => r.id)).toEqual(['2']);
    expect(filterStationOperations(ROWS, '', 'الحرارية').map((r) => r.id)).toEqual(['3']);
    expect(filterStationOperations(ROWS, 'st-form', 'ST-HEAT')).toEqual([]);
  });
});
