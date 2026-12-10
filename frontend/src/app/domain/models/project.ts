import { Entity, EntityId, IsoDate } from './common';

export type ProjectStatus = 'planning' | 'active' | 'on-hold' | 'completed';

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  planning: 'قيد التخطيط',
  active: 'قيد التنفيذ',
  'on-hold': 'متوقف مؤقتاً',
  completed: 'مكتمل',
};

/** Part 19: a template (what /projects lists) or a production copy taken from one. */
export type ProjectKind = 'template' | 'production';

export interface Project extends Entity {
  readonly code: string;
  readonly name: string;
  readonly customer: string;
  /** Program the project belongs to (null when not grouped under a program). */
  readonly programId: EntityId | null;
  /** Level 0 node: the shippable end product. */
  readonly rootNodeId: EntityId;
  /** Number of end-product units to be produced. */
  readonly productionQuantity: number;
  readonly dueDate: IsoDate;
  readonly status: ProjectStatus;
  readonly createdAt: IsoDate;
  readonly kind: ProjectKind;
  /** The template a production copy was taken from (null on templates, or when that template was deleted). */
  readonly sourceProjectId: EntityId | null;
  readonly sourceCode: string | null;
  /** 1, 2, ... per template; null on templates. */
  readonly copyNumber: number | null;
}

/** What "send to production" shows before it saves anything (dry run). */
export interface ProductionCopyPreview {
  readonly nodeCount: number;
  readonly variableCount: number;
  readonly versionCount: number;
  readonly impactCount: number;
  readonly fileCount: number;
  readonly fileBytes: number;
  readonly operationCount: number;
  readonly prefix: string;
  readonly conflicts: readonly string[];
}

export interface ProductionCopyDraft {
  readonly code: string;
  readonly name: string;
  readonly productionQuantity: number;
  readonly dueDate: IsoDate;
}

export interface ProductionCopyResult {
  readonly id: EntityId;
  readonly code: string;
  readonly copyNumber: number;
  readonly nodeCount: number;
  readonly variableCount: number;
  readonly versionCount: number;
  readonly fileCount: number;
  readonly operationCount: number;
}
