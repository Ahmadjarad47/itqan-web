import { Injectable } from '@angular/core';
import { Program } from '@domain/models';
import { ProgramRepository } from '@domain/ports/repositories';
import { HttpRepository } from '../http-repository';

interface ProgramDto {
  id: string;
  code: string;
  name: string;
  description: string;
  version?: number;
}

type ProgramDraft = Pick<Program, 'code' | 'name' | 'description'>;

@Injectable({ providedIn: 'root' })
export class HttpProgramRepository extends HttpRepository<Program, ProgramDto, ProgramDraft> implements ProgramRepository {
  protected readonly path = '/programs';

  protected fromDto(dto: ProgramDto): Program {
    return { id: dto.id, code: dto.code, name: dto.name, description: dto.description ?? '', createdAt: '', version: dto.version };
  }

  protected toCreate(draft: ProgramDraft): unknown {
    return { code: draft.code, name: draft.name, description: draft.description };
  }

  protected toUpdate(entity: Program): unknown {
    return { code: entity.code, name: entity.name, description: entity.description };
  }
}
