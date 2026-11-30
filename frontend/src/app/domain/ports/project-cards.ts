import { Discipline, EntityId, IsoDate, ProjectStatus } from '../models';

/** Which projects the cards show: '' all of them, 'none' those under no program, else one program. */
export interface ProjectCardFilter {
  readonly program: EntityId | 'none' | '';
}

/** One project card with the figures of its product tree, computed by the server. */
export interface ProjectCard {
  readonly id: EntityId;
  readonly code: string;
  readonly name: string;
  readonly customer: string;
  readonly programId: EntityId | null;
  readonly status: ProjectStatus;
  readonly dueDate: IsoDate;
  readonly productionQuantity: number;
  readonly rootNodeId: EntityId | null;
  readonly levels: number;
  readonly mainComponents: number;
  readonly models: number;
  readonly units: number;
  /** Components of the whole tree. */
  readonly components: number;
  readonly rootImageId: EntityId | null;
  readonly rootDiscipline: Discipline | null;
  readonly progress: number;
  /** Null when the signed-in employee may not see costs. */
  readonly unitCost: number | null;
}

/** Counted over every project, whatever the filter. */
export interface ProjectCardCounts {
  readonly all: number;
  readonly withoutProgram: number;
  readonly programs: readonly { readonly programId: EntityId; readonly projects: number }[];
}

export interface ProjectCardPage {
  readonly items: readonly ProjectCard[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly counts: ProjectCardCounts;
}
