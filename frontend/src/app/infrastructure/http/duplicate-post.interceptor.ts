import { HttpEvent, HttpInterceptorFn } from '@angular/common/http';
import { Observable, finalize, share } from 'rxjs';
import { API_BASE } from './api-error';

/** The POSTs on their way to the server, by method + address + body. */
const inFlight = new Map<string, Observable<HttpEvent<unknown>>>();

/**
 * A double click on «create» (or Enter pressed twice) sends the same POST twice before the first answer arrives, and the server,
 * which cannot tell it from two real requests, saves two records (two purchase requests, two tasks...). While a POST is on its way,
 * an identical one (same address, same body) joins it and gets the same answer instead of being sent again.
 * Files (FormData) and sign-in are left alone: they are not repeated by accident, and their bodies cannot be compared.
 *
 * Each POST sent also carries a new Idempotency-Key (the joined ones share it): the server runs a request with a given key once and
 * answers a repeat with the first answer, which covers what this tab cannot see (a retry after a lost answer, a request replayed).
 */
export const duplicatePostInterceptor: HttpInterceptorFn = (request, next) => {
  if (request.method !== 'POST' || !request.url.startsWith(API_BASE) || request.body instanceof FormData || request.url.endsWith('/auth/login')) {
    return next(request);
  }
  const key = `${request.urlWithParams} ${JSON.stringify(request.body ?? null)}`;
  const running = inFlight.get(key);
  if (running) return running;

  const keyed = request.headers.has('Idempotency-Key') ? request : request.clone({ setHeaders: { 'Idempotency-Key': crypto.randomUUID() } });
  const shared = next(keyed).pipe(
    finalize(() => inFlight.delete(key)),
    share(),
  );
  inFlight.set(key, shared);
  return shared;
};
