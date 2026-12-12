import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { MaintenanceService } from '@core/maintenance/maintenance.service';
import { catchError, throwError } from 'rxjs';
import { API_BASE, ApiError } from './api-error';

export const MAINTENANCE_CODE = 'System.Maintenance';

/**
 * Sits outside {@link apiInterceptor}, so it sees the failure already read as an {@link ApiError}:
 * a 503 `System.Maintenance` (a restore is running) puts the whole app behind the maintenance overlay.
 */
export const maintenanceInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith(API_BASE)) return next(request);
  const maintenance = inject(MaintenanceService);
  return next(request).pipe(
    catchError((error: unknown) => {
      if (error instanceof ApiError && error.status === 503 && error.code === MAINTENANCE_CODE) maintenance.enter();
      return throwError(() => error);
    }),
  );
};
