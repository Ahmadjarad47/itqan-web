import { HasCustomFields } from './custom-field';
import { Attachment } from './attachment';
import { Entity, EntityId, IsoDate, Unit } from './common';
import { Discipline } from './discipline';
import type { Variability } from './configuration';

export type SourcingDecision = 'make' | 'buy';

export const SOURCING_LABELS: Record<SourcingDecision, string> = {
  make: 'تصنيع',
  buy: 'شراء',
};

/** Warehouse item consumed directly by a component (usually raw material at level N). */
export interface MaterialAssignment {
  readonly materialId: EntityId;
  readonly quantity: number;
}

/**
 * A node in the recursive product tree (parent-child). The level is derived from
 * the depth of the node, so the tree supports an unlimited number of levels.
 */
export interface BomNode extends Entity, HasCustomFields {
  readonly projectId: EntityId;
  readonly parentId: EntityId | null;
  readonly code: string;
  readonly name: string;
  readonly description: string;
  readonly discipline: Discipline;
  /** Person responsible for the component (engineer / owner of the item). */
  readonly ownerId: EntityId | null;
  /** The owner's name as the server sends it with the component. */
  readonly ownerName?: string | null;
  /** Usage quantity inside the parent (multiplier). */
  readonly quantity: number;
  readonly unit: Unit;
  /** The picture on screen (an object URL made from the server's bytes, or the one just picked); a generated visual is used when empty. */
  readonly image: string | null;
  /** Id of the picture the server holds for this component. */
  readonly imageId?: string | null;
  readonly decision: SourcingDecision | null;
  /** Purchase unit price, used by the cost roll-up for bought parts. */
  readonly purchaseUnitPrice: number | null;
  readonly attachments: readonly Attachment[];
  readonly materials: readonly MaterialAssignment[];
  readonly createdAt: IsoDate;
  /** Spec 13 classification: null while unclassified. Part 19 carries it on the tree and on the component. */
  readonly variability?: Variability | null;
  /** Versions that are not retired. */
  readonly activeVersionCount?: number;
  /** The component's current version (variable components only). */
  readonly currentVersionId?: EntityId | null;
  readonly currentVersionCode?: string | null;
}

export const LEVEL_TITLES = ['المنتج النهائي', 'المكونات الرئيسية', 'المكونات الفرعية'] as const;

export function levelTitle(level: number): string {
  return LEVEL_TITLES[level] ?? 'مكونات فرعية / أجزاء تفصيلية';
}
