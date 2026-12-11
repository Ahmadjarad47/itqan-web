import { HttpErrorResponse } from '@angular/common/http';

/** Base path of the REST API (the dev server and Caddy both forward it). */
export const API_BASE = '/api/v1';

/** A failed API call, read from the server's problem+json (Arabic `detail`, machine `code`). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly title: string,
    readonly detail: string,
    readonly fieldErrors: Readonly<Record<string, readonly string[]>> = {},
    readonly traceId?: string,
  ) {
    super(detail || title);
    this.name = 'ApiError';
  }

  get isConflict(): boolean {
    return this.status === 409;
  }

  /** The record changed since it was read (412). */
  get isStale(): boolean {
    return this.status === 412;
  }
}

interface Problem {
  title?: string;
  status?: number;
  detail?: string;
  code?: string;
  traceId?: string;
  errors?: Record<string, string[]>;
}

export function toApiError(response: HttpErrorResponse): ApiError {
  if (response.status === 0) {
    return new ApiError(0, 'Network.Unreachable', 'لا يوجد اتصال', 'تعذّر الاتصال بالخادم. تحقّق من الشبكة وأعد المحاولة.');
  }
  const body = (typeof response.error === 'object' && response.error ? response.error : {}) as Problem;
  return new ApiError(
    response.status,
    body.code ?? `Http.${response.status}`,
    body.title ?? 'حدث خطأ',
    // A validation problem names its fields in errors: show the first message rather than the bare title.
    body.detail ?? Object.values(body.errors ?? {}).flat()[0] ?? body.title ?? 'حدث خطأ غير متوقع.',
    body.errors ?? {},
    body.traceId,
  );
}
