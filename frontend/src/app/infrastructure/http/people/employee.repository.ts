import { Injectable } from '@angular/core';
import { Employee } from '@domain/models';
import { EmployeeDraft, EmployeeRepository } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { HttpRepository, ifMatch } from '../http-repository';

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
}
