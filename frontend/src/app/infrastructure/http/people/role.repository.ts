import { Injectable } from '@angular/core';
import { Permission, Role } from '@domain/models';
import { RoleDraft, RoleRepository } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { HttpRepository, ifMatch } from '../http-repository';

interface RoleDto {
  id: string;
  name: string;
  description: string;
  color: string;
  isSystem: boolean;
  isAdministrator: boolean;
  permissions?: Permission[];
  version: number;
}

@Injectable({ providedIn: 'root' })
export class HttpRoleRepository extends HttpRepository<Role, RoleDto, RoleDraft> implements RoleRepository {
  protected readonly path = '/roles';
  protected override readonly fullList = true;

  async employeeCounts(): Promise<ReadonlyMap<string, number>> {
    const rows = await firstValueFrom(this.http.get<{ id: string; employeeCount: number }[]>(this.url()));
    return new Map(rows.map((row) => [row.id, row.employeeCount]));
  }

  protected fromDto(dto: RoleDto): Role {
    return {
      id: dto.id,
      name: dto.name,
      description: dto.description,
      color: dto.color,
      system: dto.isSystem,
      isAdministrator: dto.isAdministrator,
      permissions: dto.permissions ?? [],
      version: dto.version,
    };
  }

  protected toCreate(draft: RoleDraft): unknown {
    return { name: draft.name, description: draft.description, color: draft.color, copyFromRoleId: draft.copyFromRoleId ?? null };
  }

  protected toUpdate(entity: Role): unknown {
    return { name: entity.name, description: entity.description, color: entity.color };
  }

  async setPermissions(role: Role, permissions: readonly string[]): Promise<Role> {
    return this.fromDto(await firstValueFrom(this.http.put<RoleDto>(this.url(`/${role.id}/permissions`), { permissions }, { headers: ifMatch(await this.versionOf(role)) })));
  }
}
