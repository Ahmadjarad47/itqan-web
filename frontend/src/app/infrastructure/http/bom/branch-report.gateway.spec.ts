import { fileNameFrom } from './branch-report.gateway';

describe('fileNameFrom', () => {
  it('prefers the UTF-8 name so Arabic survives', () => {
    const header = `attachment; filename="report.xlsx"; filename*=UTF-8''${encodeURIComponent('تقرير-A1-2026-12-09.xlsx')}`;
    expect(fileNameFrom(header)).toBe('تقرير-A1-2026-12-09.xlsx');
  });

  it('falls back to the plain name', () => {
    expect(fileNameFrom('attachment; filename="report.xlsx"')).toBe('report.xlsx');
  });

  it('returns null without a header', () => {
    expect(fileNameFrom(null)).toBeNull();
  });
});
