import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { API_BASE, ApiError, toApiError } from './api-error';
import { HttpAuthGateway } from './http-auth.gateway';

const NO_RENEWAL = [`${API_BASE}/auth/login`, `${API_BASE}/auth/refresh`];

/**
 * For every API call: adds the Bearer token, renews it once on a 401 and retries, and turns any failure
 * into an {@link ApiError} (the server's Arabic problem+json message).
 */
export const apiInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith(API_BASE)) return next(request);
  const auth = inject(HttpAuthGateway);

  const withToken = (req: HttpRequest<unknown>) => {
    const token = auth.accessToken();
    return next(token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req);
  };

  return withToken(request).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse)) return throwError(() => error);
      const canRenew = error.status === 401 && auth.accessToken() !== null && !NO_RENEWAL.includes(request.url);
      if (!canRenew) return throwError(() => toApiError(error));
      return auth.renew().pipe(
        switchMap((renewed) => (renewed ? withToken(request) : throwError(() => toApiError(error)))),
        catchError((retry: unknown) => throwError(() => (retry instanceof HttpErrorResponse ? toApiError(retry) : (retry as ApiError)))),
      );
    }),
  );
};
