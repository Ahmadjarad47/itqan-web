import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SessionStore } from '@application/state/session.store';
import { MaintenanceService } from '@core/maintenance/maintenance.service';
import { Backup, BackupList } from '@domain/models';
import { BackupGateway } from '@domain/ports/backup.gateway';
import { BackupsCard, BACKUP_POLL_MS } from './backups-card';
import { formatBytes } from './bytes';

const backup = (over: Partial<Backup> = {}): Backup => ({
  id: 'b1',
  name: 'erp101-20261212-101500',
  kind: 'manual',
  status: 'ready',
  createdAt: '2026-12-12T10:15:00Z',
  finishedAt: '2026-12-12T10:16:00Z',
  createdBy: { id: 'u1', name: 'أحمد' },
  databaseBytes: 5 * 1024 * 1024,
  fileCount: 3,
  fileBytes: 2 * 1024 * 1024,
  totalBytes: 7 * 1024 * 1024,
  error: null,
  ...over,
});

describe('BackupsCard', () => {
  let administrator: ReturnType<typeof signal<boolean>>;
  let list: BackupList;
  let reads: number;
  let restores: { id: string; confirmName: string }[];
  const maintenanceEntered: unknown[] = [];

  beforeEach(() => {
    vi.useFakeTimers();
    administrator = signal(true);
    list = { items: [backup()], freeBytes: 3 * 1024 ** 3, busy: null };
    reads = 0;
    restores = [];
    maintenanceEntered.length = 0;
    TestBed.configureTestingModule({
      providers: [
        { provide: SessionStore, useValue: { isAdministrator: administrator } },
        { provide: MaintenanceService, useValue: { enter: (options: unknown) => maintenanceEntered.push(options) } },
        {
          provide: BackupGateway,
          useValue: {
            list: async () => {
              reads++;
              return list;
            },
            create: async () => backup({ id: 'b2', status: 'running' }),
            restore: async (id: string, confirmName: string) => (restores.push({ id, confirmName }), 'safety-1'),
          },
        },
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  const settle = async () => {
    await vi.advanceTimersByTimeAsync(0);
  };

  async function mount() {
    const fixture = TestBed.createComponent(BackupsCard);
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    return fixture;
  }

  const text = (fixture: Awaited<ReturnType<typeof mount>>) => (fixture.nativeElement as HTMLElement).textContent ?? '';

  it('is hidden for anyone but the administrator, and reads nothing', async () => {
    administrator.set(false);
    const fixture = await mount();
    expect(text(fixture)).not.toContain('النسخ الاحتياطي');
    expect(reads).toBe(0);
  });

  it('lists the backups with the free disk space for the administrator', async () => {
    const fixture = await mount();
    const content = text(fixture);
    expect(content).toContain('النسخ الاحتياطي');
    expect(content).toContain('3 غيغابايت');
    expect(content).toContain('يدوية');
    expect(content).toContain('جاهزة');
    expect(content).toContain('3 ملف (2 ميغابايت)');
  });

  it('shows a scheduled backup as «تلقائية» by «النظام»', async () => {
    list = { ...list, items: [backup({ id: 'b9', kind: 'scheduled', createdBy: { id: '00000000-0000-0000-0000-000000000000', name: 'النظام' } })] };
    const content = text(await mount());
    expect(content).toContain('تلقائية');
    expect(content).toContain('النظام');
  });

  it('refreshes every 3 seconds while a backup is running, and stops once it is done', async () => {
    list = { items: [backup({ status: 'running' })], freeBytes: 1, busy: { operation: 'backup', backupId: 'b1', startedAt: '2026-12-12T10:15:00Z' } };
    const fixture = await mount();
    expect(reads).toBe(1);
    await vi.advanceTimersByTimeAsync(BACKUP_POLL_MS);
    expect(reads).toBe(2);
    await vi.advanceTimersByTimeAsync(BACKUP_POLL_MS);
    expect(reads).toBe(3);

    list = { items: [backup()], freeBytes: 1, busy: null };
    await vi.advanceTimersByTimeAsync(BACKUP_POLL_MS);
    fixture.detectChanges();
    expect(reads).toBe(4);
    await vi.advanceTimersByTimeAsync(BACKUP_POLL_MS * 3);
    expect(reads).toBe(4);
  });

  it('stops polling when the card is destroyed', async () => {
    list = { items: [backup({ status: 'running' })], freeBytes: 1, busy: null };
    const fixture = await mount();
    fixture.destroy();
    await vi.advanceTimersByTimeAsync(BACKUP_POLL_MS * 3);
    expect(reads).toBe(1);
  });

  it('disables create while a backup or restore holds the slot', async () => {
    list = { items: [backup()], freeBytes: 1, busy: { operation: 'backup', backupId: null, startedAt: '' } };
    const fixture = await mount();
    const create = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find((b) => b.textContent?.includes('إنشاء نسخة احتياطية'))!;
    expect(create.disabled).toBe(true);
  });

  it('keeps the restore button disabled until the typed name matches exactly, then restores', async () => {
    const fixture = await mount();
    const host = fixture.nativeElement as HTMLElement;
    const open = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('استعادة'))!;
    open.click();
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();

    const input = host.querySelector('input[aria-label="اسم النسخة للتأكيد"]') as HTMLInputElement;
    const confirm = () => [...host.querySelectorAll('button.btn--danger')].find((b) => b.textContent?.includes('استعادة')) as HTMLButtonElement;
    expect(host.textContent).toContain('ستضيع كل البيانات والملفات');
    expect(confirm().disabled).toBe(true);

    input.value = 'erp101-20261212-1015';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(confirm().disabled).toBe(true);

    input.value = 'erp101-20261212-101500 ';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(confirm().disabled).toBe(true);

    input.value = 'erp101-20261212-101500';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(confirm().disabled).toBe(false);

    confirm().click();
    await settle();
    expect(restores).toEqual([{ id: 'b1', confirmName: 'erp101-20261212-101500' }]);
    expect(maintenanceEntered).toEqual([{ safetyBackupId: 'safety-1' }]);
  });
});

describe('formatBytes', () => {
  it('writes sizes in Arabic units', () => {
    expect(formatBytes(0)).toBe('0 بايت');
    expect(formatBytes(1536)).toBe('1.5 كيلوبايت');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5 ميغابايت');
    expect(formatBytes(2.25 * 1024 ** 3)).toBe('2.3 غيغابايت');
    expect(formatBytes(null)).toBe('—');
  });
});
