import { Injectable } from '@angular/core';
import { Employee } from '@domain/models';
import { EmployeeFilter, EmployeeListPage } from '@domain/ports/employee-list';
import { EmployeeDraft, EmployeeRepository } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { HttpRepository, ifMatch, PagedDto } from '../http-repository';

interface EmployeeDto {
  id: string;
  name: string;
  title: string;
  email: string;
  departmentId: string;
  roleId: string;
  isActive: boolean;
  mustChangePassword?: boolean;
  version?: number;
}

@Injectable({ providedIn: 'root' })
export class HttpEmployeeRepository extends HttpRepository<Employee, EmployeeDto, EmployeeDraft> implements EmployeeRepository {
  protected readonly path = '/employees';

  async list(filter: EmployeeFilter, page: number, pageSize: number): Promise<EmployeeListPage> {
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (filter.q.trim()) params.set('q', filter.q.trim());
    if (filter.roleId) params.set('roleId', filter.roleId);
    if (filter.departmentId) params.set('departmentId', filter.departmentId);
    if (filter.status) params.set('active', String(filter.status === 'active'));
    const result = await firstValueFrom(this.http.get<PagedDto<EmployeeDto>>(this.url(`?${params}`)));
    return { items: result.items.map((dto) => this.fromDto(dto)), page: result.page, pageSize: result.pageSize, total: result.total };
  }

  protected fromDto(dto: EmployeeDto): Employee {
    return {
      id: dto.id,
      name: dto.name,
      title: dto.title,
      email: dto.email,
      departmentId: dto.departmentId,
      roleId: dto.roleId,
      active: dto.isActive,
      mustChangePassword: dto.mustChangePassword,
      version: dto.version,
    };
  }

  protected toCreate(draft: EmployeeDraft): unknown {
    return { name: draft.name, title: draft.title, email: draft.email, departmentId: draft.departmentId, roleId: draft.roleId, password: draft.password };
  }

  protected toUpdate(entity: Employee): unknown {
    return { name: entity.name, title: entity.title, email: entity.email, departmentId: entity.departmentId, roleId: entity.roleId };
  }

  async setActive(employee: Employee, active: boolean): Promise<Employee> {
    const action = active ? 'activate' : 'deactivate';
    return this.fromDto(await firstValueFrom(this.http.post<EmployeeDto>(this.url(`/${employee.id}/${action}`), null, { headers: ifMatch(await this.versionOf(employee)) })));
  }

  async resetPassword(employee: Employee, newPassword: string): Promise<Employee> {
    return this.fromDto(await firstValueFrom(this.http.post<EmployeeDto>(this.url(`/${employee.id}/reset-password`), { newPassword })));
  }

  async removeLoginBlock(employee: Employee): Promise<void> {
    await firstValueFrom(this.http.delete<void>(this.url(`/${employee.id}/login-block`)));
  }
}
