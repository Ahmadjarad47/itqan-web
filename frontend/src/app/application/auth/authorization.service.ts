import { computed, inject, Injectable } from '@angular/core';
import { Permission } from '@domain/models';
import { SessionStore } from '../state/session.store';

/**
 * Role-based access control for the signed-in employee. The server sends the effective permissions
 * with `/me`, so the UI only mirrors what the API will enforce.
 */
@Injectable({ providedIn: 'root' })
export class AuthorizationService {
  private readonly session = inject(SessionStore);

  readonly role = computed(() => this.session.user()?.role ?? null);
  readonly permissions = computed(() => new Set<Permission>(this.session.user()?.permissions ?? []));

  can(permission: Permission): boolean {
    return this.permissions().has(permission);
  }

  canAny(permissions: readonly Permission[]): boolean {
    return permissions.some((p) => this.can(p));
  }
}
