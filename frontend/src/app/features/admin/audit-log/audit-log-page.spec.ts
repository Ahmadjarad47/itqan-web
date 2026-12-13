import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EmployeeStore } from '@application/state/organization.store';
import { AuditEntry, AuditFilter } from '@domain/models';
import { AuditLogGateway } from '@domain/ports/audit-log.gateway';
import { auditParams, localDayStart } from '@infrastructure/http/system/audit-log.gateway';
import { auditRows, changedFields, entityLabel, formatValue, recordName } from './audit-labels';
import { AUDIT_PAGE_SIZE, AuditLogPage } from './audit-log-page';

const entry = (over: Partial<AuditEntry> = {}): AuditEntry => ({
  id: 'a1',
  at: '2026-12-13T08:30:00Z',
  entity: 'procurement.suppliers',
  entityId: '01970000-0000-7000-8000-000000000001',
  action: 'update',
  user: { id: 'u1', name: 'أحمد' },
  recordName: '',
  before: { name: 'مورد قديم', rating: 4, updatedAt: '2026-12-01T00:00:00Z' },
  after: { name: 'مورد جديد', rating: 5, updatedAt: '2026-12-13T08:30:00Z' },
  ...over,
});

const noFilter: AuditFilter = { entity: '', action: '', userId: '', entityId: '', from: '', to: '' };

describe('audit labels', () => {
  it('names the kind of record in Arabic and keeps an unknown table as it is', () => {
    expect(entityLabel('procurement.suppliers')).toBe('مورد');
    expect(entityLabel('x.unknown')).toBe('x.unknown');
  });

  it('finds a readable name and the changed columns without the stamps', () => {
    expect(recordName(entry())).toBe('مورد جديد');
    expect(recordName(entry({ action: 'delete', after: null, before: { code: 'PR-1' } }))).toBe('PR-1');
    expect(recordName(entry({ after: { rating: 5 }, recordName: 'من السجل' }))).toBe('من السجل');
    expect(changedFields(entry())).toEqual(['name', 'rating']);
    expect(changedFields(entry({ action: 'insert' }))).toEqual([]);
  });

  it('lists every column with its value before and after', () => {
    const rows = auditRows(entry());
    expect(rows.find((r) => r.field === 'name')).toEqual({ field: 'name', label: 'الاسم', before: 'مورد قديم', after: 'مورد جديد' });
    expect(formatValue(true)).toBe('نعم');
    expect(formatValue(null)).toBe('—');
    expect(formatValue(['a', 'b'])).toBe('a، b');
  });
});

describe('audit query parameters', () => {
  it('sends only the filters that are set, with "to" as the start of the next local day', () => {
    const params = auditParams({ ...noFilter, action: 'delete', from: '2026-12-01', to: '2026-12-05' }, 2, 25);
    expect(params.get('action')).toBe('delete');
    expect(params.get('entity')).toBeNull();
    expect(params.get('page')).toBe('2');
    expect(params.get('from')).toBe(new Date(2026, 11, 1).toISOString());
    expect(params.get('to')).toBe(new Date(2026, 11, 6).toISOString());
    expect(localDayStart('2026-12-31', 1)).toBe(new Date(2027, 0, 1).toISOString());
  });
});

describe('AuditLogPage', () => {
  let calls: { filter: AuditFilter; page: number; size: number }[];

  beforeEach(() => {
    calls = [];
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuditLogGateway,
          useValue: {
            search: (filter: AuditFilter, page: number, size: number) => {
              calls.push({ filter, page, size });
              return Promise.resolve({ items: [entry()], page, pageSize: size, total: 60 });
            },
          },
        },
        { provide: EmployeeStore, useValue: { all: signal([{ id: 'u1', name: 'أحمد' }]) } },
      ],
    });
  });

  it('shows a page of changes and filters a record from its row', async () => {
    const fixture = TestBed.createComponent(AuditLogPage);
    await fixture.whenStable();
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(calls[0]).toEqual({ filter: noFilter, page: 1, size: AUDIT_PAGE_SIZE });
    expect(text).toContain('مورد جديد');
    expect(text).toContain('تعديل');
    expect(text).toContain('الاسم، التقييم');
    expect(text).toContain('من 60');

    const history = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button[aria-label="تاريخ هذا السجل"]')!;
    history.click();
    await fixture.whenStable();
    expect(calls.at(-1)!.filter).toEqual({ ...noFilter, entity: 'procurement.suppliers', entityId: entry().entityId });
  });
});
