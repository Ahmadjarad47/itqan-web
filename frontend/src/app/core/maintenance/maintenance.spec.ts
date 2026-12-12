import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { END_SESSION_NAVIGATION } from '@application/state/session.store';
import { provideRouter } from '@angular/router';
import { apiInterceptor } from '@infrastructure/http/api.interceptor';
import { maintenanceInterceptor } from '@infrastructure/http/maintenance.interceptor';
import { MaintenanceOverlay } from './maintenance-overlay';
import { MAINTENANCE_POLL_MS, PENDING_RESTORE_KEY, MaintenanceService } from './maintenance.service';
import { firstValueFrom } from 'rxjs';
import { BackupGateway } from '@domain/ports/backup.gateway';
import { HttpBackupGateway } from '@infrastructure/http/system/backup.gateway';
import { AuthGateway } from '@domain/ports/auth.gateway';
import { signal } from '@angular/core';

describe('maintenance overlay', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let service: MaintenanceService;
  let ended: number;

  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
    ended = 0;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([maintenanceInterceptor, apiInterceptor])),
        provideHttpClientTesting(),
        { provide: BackupGateway, useExisting: HttpBackupGateway },
        { provide: AuthGateway, useValue: { expiredCount: signal(0) } },
        { provide: END_SESSION_NAVIGATION, useValue: () => ended++ },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    service = TestBed.inject(MaintenanceService);
  });

  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
  });

  const maintenanceProblem = { code: 'System.Maintenance', title: 'النظام قيد الاستعادة', status: 503 };

  it('shows the overlay on a 503 System.Maintenance and polls the status every 3 seconds', async () => {
    const fixture = TestBed.createComponent(MaintenanceOverlay);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('النظام قيد الاستعادة');

    const call = firstValueFrom(http.get('/api/v1/projects')).catch(() => null);
    backend.expectOne('/api/v1/projects').flush(maintenanceProblem, { status: 503, statusText: 'Service Unavailable' });
    await call;
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('النظام قيد الاستعادة…');

    await vi.advanceTimersByTimeAsync(MAINTENANCE_POLL_MS);
    backend.expectOne('/api/v1/system/maintenance').flush({ active: true, operation: 'restore', startedAt: '2026-12-12T10:00:00Z' });
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(MAINTENANCE_POLL_MS);
    backend.expectOne('/api/v1/system/maintenance').flush({ active: false, operation: 'restore', startedAt: '', outcome: { status: 'succeeded', safetyBackupId: 's0' } });
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('انتهت الاستعادة');
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(button.textContent).toContain('تسجيل الدخول');
    button.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(ended).toBe(1);
  });

  it('reports a failed restore', async () => {
    const fixture = TestBed.createComponent(MaintenanceOverlay);
    service.enter();
    await vi.advanceTimersByTimeAsync(MAINTENANCE_POLL_MS);
    backend.expectOne('/api/v1/system/maintenance').flush({ active: false, outcome: { status: 'failed', safetyBackupId: 's0', message: null } });
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('تعذّرت الاستعادة');
  });

  it('ignores other 503s and other errors', async () => {
    const call = firstValueFrom(http.get('/api/v1/projects')).catch(() => null);
    backend.expectOne('/api/v1/projects').flush({ code: 'Http.503' }, { status: 503, statusText: 'x' });
    await call;
    expect(service.visible()).toBe(false);
  });

  it('remembers a restore started here, so the overlay comes back after the reload that ends the revoked session', async () => {
    service.enter({ safetyBackupId: 's3' });
    expect(JSON.parse(sessionStorage.getItem(PENDING_RESTORE_KEY)!).id).toBe('s3');
    service.stop();
    const again = TestBed.runInInjectionContext(() => new MaintenanceService());
    expect(again.phase()).toBe('running');
    await vi.advanceTimersByTimeAsync(0);
    backend.match('/api/v1/system/maintenance').forEach(r => r.flush({ active: false, outcome: { status: 'succeeded', safetyBackupId: 's3' } }));
    await vi.advanceTimersByTimeAsync(0);
    expect(again.phase()).toBe('finished');
    again.signInAgain();
    expect(sessionStorage.getItem(PENDING_RESTORE_KEY)).toBeNull();
  });

  it('after the admin starts a restore, ignores an earlier restore\'s outcome and ends on this one\'s', async () => {
    service.enter({ safetyBackupId: 's2' });
    await vi.advanceTimersByTimeAsync(0);
    // The safety backup is still running: the server is not in maintenance and still reports the previous restore.
    backend.expectOne('/api/v1/system/maintenance').flush({ active: false, outcome: { status: 'succeeded', safetyBackupId: 's1' } });
    await vi.advanceTimersByTimeAsync(0);
    expect(service.phase()).toBe('running');
    await vi.advanceTimersByTimeAsync(MAINTENANCE_POLL_MS);
    backend.expectOne('/api/v1/system/maintenance').flush({ active: true, operation: 'restore' });
    await vi.advanceTimersByTimeAsync(MAINTENANCE_POLL_MS);
    backend.expectOne('/api/v1/system/maintenance').flush({ active: false, outcome: { status: 'succeeded', safetyBackupId: 's2' } });
    await vi.advanceTimersByTimeAsync(0);
    expect(service.phase()).toBe('finished');
    expect(service.outcome()?.success).toBe(true);
  });
});
