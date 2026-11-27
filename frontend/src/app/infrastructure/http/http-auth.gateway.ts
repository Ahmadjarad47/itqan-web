import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Me } from '@domain/models';
import { AuthGateway } from '@domain/ports/auth.gateway';
import { catchError, finalize, firstValueFrom, map, Observable, of, shareReplay, tap } from 'rxjs';
import { API_BASE } from './api-error';

interface SessionResponse {
  readonly accessToken: string;
  readonly expiresAt: string;
  readonly mustChangePassword: boolean;
}

/**
 * Holds the access token in memory (never in storage) and talks to `/auth/*`.
 * The 7-day renewal token lives in an HttpOnly cookie the browser sends by itself.
 */
@Injectable({ providedIn: 'root' })
export class HttpAuthGateway extends AuthGateway {
  private readonly http = inject(HttpClient);
  private readonly token = signal<string | null>(null);
  private inFlight: Observable<boolean> | null = null;

  readonly expiredCount = signal(0);

  accessToken(): string | null {
    return this.token();
  }

  async login(email: string, password: string): Promise<void> {
    const session = await this.post('/auth/login', { email, password });
    this.token.set(session.accessToken);
  }

  async restore(): Promise<boolean> {
    return firstValueFrom(this.renew());
  }

  async logout(): Promise<void> {
    try {
      await firstValueFrom(this.http.post(`${API_BASE}/auth/logout`, null));
    } finally {
      this.token.set(null);
    }
  }

  me(): Promise<Me> {
    return firstValueFrom(this.http.get<Me>(`${API_BASE}/me`));
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const session = await this.post('/me/password', { currentPassword, newPassword });
    this.token.set(session.accessToken);
  }

  /**
   * Gets a new access token from the renewal cookie. Calls made at the same moment share one request,
   * because each renewal rotates the cookie and a second use of the old one would end every session.
   */
  renew(): Observable<boolean> {
    this.inFlight ??= this.http.post<SessionResponse>(`${API_BASE}/auth/refresh`, null).pipe(
      tap((session) => this.token.set(session.accessToken)),
      map(() => true),
      catchError(() => {
        const hadSession = this.token() !== null;
        this.token.set(null);
        if (hadSession) this.expiredCount.update((n) => n + 1);
        return of(false);
      }),
      finalize(() => (this.inFlight = null)),
      shareReplay(1),
    );
    return this.inFlight;
  }

  private post(path: string, body: unknown): Promise<SessionResponse> {
    return firstValueFrom(this.http.post<SessionResponse>(`${API_BASE}${path}`, body));
  }
}
