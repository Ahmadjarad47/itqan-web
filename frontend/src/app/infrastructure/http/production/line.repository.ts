import { Injectable } from '@angular/core';
import { ProductionLine } from '@domain/models';
import { LineDraft, LineRepository } from '@domain/ports/repositories';
import { HttpRepository } from '../http-repository';

interface LineDto {
  id: string;
  code: string;
  name: string;
  workstationCount?: number;
  version: number;
}

/** Production lines (spec 12): added by the user; stations are placed under them. */
@Injectable({ providedIn: 'root' })
export class HttpLineRepository extends HttpRepository<ProductionLine, LineDto, LineDraft> implements LineRepository {
  protected readonly path = '/production/lines';

  protected fromDto(dto: LineDto): ProductionLine {
    return { id: dto.id, code: dto.code, name: dto.name, workstationCount: dto.workstationCount ?? 0, version: dto.version };
  }

  protected toCreate(draft: LineDraft): unknown {
    return { code: draft.code, name: draft.name };
  }

  protected toUpdate(line: ProductionLine): unknown {
    return { code: line.code, name: line.name };
  }
}
