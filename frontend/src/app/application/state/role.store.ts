import { computed, inject, Injectable } from '@angular/core';
import { ALL_PERMISSIONS, EntityId, Permission, Role } from '@domain/models';
import { RoleDraft, RoleRepository } from '@domain/ports/repositories';
import { RemoteEntityStore } from './entity-store';

@Injectable({ providedIn: 'root' })
export class RoleStore extends RemoteEntityStore<Role, RoleDraft> {
  protected readonly repository = inject(RoleRepository);

  readonly sorted = computed(() => [...this.all()].sort((a, b) => Number(b.system) - Number(a.system) || a.name.localeCompare(b.name, 'ar')));

  employeeCounts(): Promise<ReadonlyMap<EntityId, number>> {
    return (this.repository as RoleRepository).employeeCounts();
  }

  /** `copyFromRoleId` makes the new role start with that role's permissions; otherwise it starts with `dashboard.view` only. */
  async create(data: RoleDraft): Promise<Role> {
    return this.add(data);
  }

  update(id: EntityId, changes: Partial<Pick<Role, 'name' | 'description' | 'color'>>): void {
    this.edit(id, changes);
  }

  /** The administrator role always keeps the full permission set. */
  setPermissions(id: EntityId, permissions: readonly Permission[]): void {
    const role = this.find(id);
    if (!role || role.isAdministrator) return;
    const next = ALL_PERMISSIONS.filter((p) => permissions.includes(p));
    this.command(id, { permissions: next }, (latest) => this.repository.setPermissions(latest, next));
  }

  togglePermission(id: EntityId, permission: Permission): void {
    const role = this.find(id);
    if (!role) return;
    const has = role.permissions.includes(permission);
    this.setPermissions(id, has ? role.permissions.filter((p) => p !== permission) : [...role.permissions, permission]);
  }

  /** False when the role is built in or the server refuses (for example employees still hold it). */
  async remove(id: EntityId): Promise<boolean> {
    const role = this.find(id);
    if (!role || role.system) return false;
    return this.drop((r) => r.id === id);
  }
}
