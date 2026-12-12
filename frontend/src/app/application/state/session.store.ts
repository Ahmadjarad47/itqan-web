import { DOCUMENT } from '@angular/common';
import { computed, effect, inject, Injectable, InjectionToken, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { Me } from '@domain/models';
import { AuthGateway } from '@domain/ports/auth.gateway';
import { clearAllDrafts, setDraftOwner } from '@shared/ui/form-draft/form-draft';

/**
 * Leaves the app for a fresh page once the session ends (sign-out or expiry). A full page load drops every
 * in-memory store, cache and live channel of the previous employee, so the next one on this tab starts empty.
 * Tests replace it.
 */
export const END_SESSION_NAVIGATION = new InjectionToken<() => void>('END_SESSION_NAVIGATION', {
  providedIn: 'root',
  factory: () => {
    const document = inject(DOCUMENT);
    return () => document.location.assign(new URL('login', document.baseURI).href);
  },
});

export type Theme = 'light' | 'dark';
export type SessionStatus = 'unknown' | 'anonymous' | 'authenticated';

const THEME_KEY = 'erp101.theme';

function readPreference(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writePreference(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Preferences are a convenience only.
  }
}

/** The signed-in employee (from the server) and UI preferences. */
@Injectable({ providedIn: 'root' })
export class SessionStore {
  private readonly gateway = inject(AuthGateway);
  private readonly router = inject(Router);
  private readonly endSession = inject(END_SESSION_NAVIGATION);

  readonly status = signal<SessionStatus>('unknown');
  readonly user = signal<Me | null>(null);
  readonly theme = signal<Theme>((readPreference(THEME_KEY) as Theme | null) ?? 'light');

  readonly userId = computed(() => this.user()?.id ?? '');
  readonly displayName = computed(() => this.user()?.name ?? '—');
  readonly displayTitle = computed(() => this.user()?.title ?? '');
  readonly isSignedIn = computed(() => this.status() === 'authenticated');
  readonly mustChangePassword = computed(() => this.user()?.mustChangePassword ?? false);
  readonly isAdministrator = computed(() => this.user()?.role.isAdministrator ?? false);

  constructor() {
    effect(() => {
      document.documentElement.dataset['theme'] = this.theme();
      writePreference(THEME_KEY, this.theme());
    });

    // The server refused to renew the session: go back to the sign-in page.
    // This employee's drafts stay (kept under their id) so they find them after signing in again.
    effect(() => {
      if (this.gateway.expiredCount() === 0) return;
      untracked(() => {
        this.clear();
        void this.router.navigate(['/login']);
        this.endSession();
      });
    });
  }

  /** Resumes the session from the renewal cookie when the app starts. */
  async restore(): Promise<void> {
    if (await this.gateway.restore().catch(() => false)) {
      await this.loadUser();
    } else {
      this.status.set('anonymous');
    }
  }

  async login(email: string, password: string): Promise<void> {
    await this.gateway.login(email, password);
    await this.loadUser();
  }

  /** Signs out, removes the form drafts kept in this browser and reloads on the sign-in page (nothing of this employee stays in memory). */
  async logout(): Promise<void> {
    try {
      await this.gateway.logout();
    } finally {
      this.clear();
      clearAllDrafts();
      this.endSession();
    }
  }

  /**
   * Ends the session without asking the server (a restore already revoked every token): forgets the employee here and reloads on the sign-in page.
   * Their drafts stay, as when a session expires.
   */
  async abandon(): Promise<void> {
    this.clear();
    await this.router.navigate(['/login']).catch(() => false);
    this.endSession();
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await this.gateway.changePassword(currentPassword, newPassword);
    await this.loadUser();
  }

  /** Reads the signed-in employee again: an administrator may have changed their role or its permissions. */
  async reloadUser(): Promise<void> {
    if (this.status() === 'authenticated') await this.loadUser().catch(() => undefined);
  }

  toggleTheme(): void {
    this.theme.update((theme) => (theme === 'light' ? 'dark' : 'light'));
  }

  private async loadUser(): Promise<void> {
    const me = await this.gateway.me();
    setDraftOwner(me.id);
    this.user.set(me);
    this.status.set('authenticated');
  }

  private clear(): void {
    setDraftOwner('');
    this.user.set(null);
    this.status.set('anonymous');
  }
}
