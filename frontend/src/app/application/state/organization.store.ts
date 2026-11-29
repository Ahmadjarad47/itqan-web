import { computed, inject, Injectable } from '@angular/core';
import { Department, EntityId, Employee } from '@domain/models';
import { DepartmentRepository, EmployeeDraft, EmployeeRepository } from '@domain/ports/repositories';
import { RemoteEntityStore } from './entity-store';

@Injectable({ providedIn: 'root' })
export class DepartmentStore extends RemoteEntityStore<Department> {
  protected readonly repository = inject(DepartmentRepository);

  async create(data: Omit<Department, 'id' | 'version'>): Promise<Department> {
    return this.add(data);
  }

  update(id: EntityId, changes: Partial<Pick<Department, 'name' | 'icon'>>): void {
    this.edit(id, changes);
  }

  remove(id: EntityId): Promise<boolean> {
    return this.drop((d) => d.id === id);
  }
}

/** Users of the system; every user is an employee carrying one role. */
@Injectable({ providedIn: 'root' })
export class EmployeeStore extends RemoteEntityStore<Employee, EmployeeDraft> {
  protected readonly repository = inject(EmployeeRepository);

  readonly activeUsers = computed(() => this.all().filter((e) => e.active));

  inDepartment(departmentId: EntityId | null): readonly Employee[] {
    const active = this.activeUsers();
    return departmentId ? active.filter((e) => e.departmentId === departmentId) : active;
  }

  withRole(roleId: EntityId): readonly Employee[] {
    return this.all().filter((e) => e.roleId === roleId);
  }

  /** The password is the first one; the employee must change it at first sign-in. */
  async create(data: EmployeeDraft): Promise<Employee> {
    return this.add(data);
  }

  update(id: EntityId, changes: Partial<Omit<Employee, 'id' | 'version'>>): void {
    const { active, ...rest } = changes;
    if (Object.keys(rest).length) this.edit(id, rest);
    const current = this.find(id);
    if (active !== undefined && current && current.active !== active) {
      this.command(id, { active }, (latest) => this.repository.setActive(latest, active));
    }
  }

  /** Sets a new password; the employee is signed out and must change it at the next sign-in. */
  async resetPassword(id: EntityId, newPassword: string): Promise<boolean> {
    await this.settled();
    const current = this.find(id);
    if (!current) return false;
    try {
      this.replaceLocal(id, await this.repository.resetPassword(current, newPassword));
      return true;
    } catch (error) {
      await this.recover(error, [id]);
      return false;
    }
  }
}
