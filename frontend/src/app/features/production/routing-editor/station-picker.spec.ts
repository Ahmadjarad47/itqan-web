import { Workstation } from '@domain/models';
import { matchStations } from './station-picker';

const ws = (id: string, code: string, name: string): Workstation => ({
  id, code, name, hourlyRate: 4, departmentId: 'd', lineId: null, rates: [], version: 1,
});

const STATIONS = [ws('1', 'ABKANT01', 'ثني'), ws('2', 'LASER01', 'قص ليزر'), ws('3', 'WELD02', 'لحام غازي')];

describe('matchStations', () => {
  it('returns every station when nothing is typed', () => {
    expect(matchStations(STATIONS, '  ')).toHaveLength(3);
  });

  it('finds by part of the code, case ignored', () => {
    expect(matchStations(STATIONS, 'abk').map((s) => s.id)).toEqual(['1']);
  });

  it('finds by part of the name', () => {
    expect(matchStations(STATIONS, 'ليزر').map((s) => s.id)).toEqual(['2']);
  });

  it('needs every typed word', () => {
    expect(matchStations(STATIONS, 'لحام 02').map((s) => s.id)).toEqual(['3']);
    expect(matchStations(STATIONS, 'لحام 01')).toEqual([]);
  });
});
