import { computed, inject, Injectable, signal } from '@angular/core';
import { Department, EntityId, Employee } from '@domain/models';
import { EmployeeFilter, EmployeeListPage } from '@domain/ports/employee-list';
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

  /** Goes up after every change, here or by someone else: paged user lists and role counts are read again. */
  readonly revision = signal(0);

  /** One page from the server. Users not held yet are remembered, so they can be edited; held copies stay as they are. */
  async search(filter: EmployeeFilter, page: number, pageSize: number): Promise<EmployeeListPage> {
    const result = await (this.repository as EmployeeRepository).list(filter, page, pageSize);
    this.remember(result.items.filter((employee) => !this.find(employee.id)));
    return result;
  }

  override async syncOne(id: EntityId, action: 'created' | 'updated' | 'deleted'): Promise<void> {
    await super.syncOne(id, action);
    this.revision.update((n) => n + 1);
  }

  protected override reportsChanged(): void {
    this.revision.update((n) => n + 1);
    super.reportsChanged();
  }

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

  /** Lifts the sign-in block from the employee's account. */
  async removeLoginBlock(id: EntityId): Promise<boolean> {
    const current = this.find(id);
    if (!current) return false;
    try {
      await this.repository.removeLoginBlock(current);
      return true;
    } catch (error) {
      await this.recover(error, [id]);
      return false;
    }
  }
}
