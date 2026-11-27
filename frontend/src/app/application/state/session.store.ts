import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { Me } from '@domain/models';
import { AuthGateway } from '@domain/ports/auth.gateway';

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

  readonly status = signal<SessionStatus>('unknown');
  readonly user = signal<Me | null>(null);
  readonly theme = signal<Theme>((readPreference(THEME_KEY) as Theme | null) ?? 'light');

  readonly userId = computed(() => this.user()?.id ?? '');
  readonly displayName = computed(() => this.user()?.name ?? '—');
  readonly displayTitle = computed(() => this.user()?.title ?? '');
  readonly isSignedIn = computed(() => this.status() === 'authenticated');
  readonly mustChangePassword = computed(() => this.user()?.mustChangePassword ?? false);

  constructor() {
    effect(() => {
      document.documentElement.dataset['theme'] = this.theme();
      writePreference(THEME_KEY, this.theme());
    });

    // The server refused to renew the session: go back to the sign-in page.
    effect(() => {
      if (this.gateway.expiredCount() === 0) return;
      untracked(() => {
        this.clear();
        void this.router.navigate(['/login']);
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

  async logout(): Promise<void> {
    try {
      await this.gateway.logout();
    } finally {
      this.clear();
    }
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
    this.user.set(await this.gateway.me());
    this.status.set('authenticated');
  }

  private clear(): void {
    this.user.set(null);
    this.status.set('anonymous');
  }
}
