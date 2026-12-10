import { EntityId, IsoDate } from './common';

/** Spec 13: a component is fixed (one design) or variable (it has versions). */
export type Variability = 'fixed' | 'variable';
/** It drives the choice of others, is driven by them, or both at once (C4): the camera is driven by the sensor and drives the mount. */
export type InfluenceRole = 'influencer' | 'affected' | 'both';
export type VariabilityCriterion = 'market-availability' | 'development' | 'manufacturability' | 'supply' | 'other';

export const VARIABILITY_LABELS: Record<Variability, string> = { fixed: 'ثابت', variable: 'متغير' };
export const ROLE_LABELS: Record<InfluenceRole, string> = { influencer: 'مؤثر', affected: 'متأثر', both: 'مؤثر ومتأثر' };

/** C4: the component can be the influencer end of a relation. */
export const canInfluence = (role: InfluenceRole | null): boolean => role === 'influencer' || role === 'both';
/** C4: the component can be the affected end of a relation. */
export const canBeAffected = (role: InfluenceRole | null): boolean => role === 'affected' || role === 'both';
export const CRITERION_LABELS: Record<VariabilityCriterion, string> = {
  'market-availability': 'التوفر بالسوق',
  development: 'إمكانية التطوير وإضافة خصائص',
  manufacturability: 'إمكانية التصنيع',
  supply: 'إمكانية التوريد',
  other: 'أخرى',
};

export interface NodeVersion {
  readonly id: EntityId;
  readonly nodeId: EntityId;
  readonly number: number;
  /** `<component code>_v<number>`. */
  readonly code: string;
  readonly description: string;
  readonly materialId: EntityId | null;
  readonly retired: boolean;
  readonly used: boolean;
  /** Part 19 (K1): the component's current version; exactly one on a variable component. */
  readonly current: boolean;
  readonly version: number;
}

/** One row of the project's flat items table. */
export interface ProjectItem {
  readonly nodeId: EntityId;
  readonly code: string;
  readonly name: string;
  readonly level: number;
  readonly variability: Variability | null;
  readonly influenceRole: InfluenceRole | null;
  readonly criteria: readonly VariabilityCriterion[];
  readonly versions: readonly string[];
  /** Part 19: the code of the current version (one of `versions`), or null. */
  readonly currentVersion: string | null;
  readonly impactCount: number;
  readonly version: number;
}

export interface ClassificationDraft {
  readonly variability: Variability | null;
  readonly criteria: readonly VariabilityCriterion[];
  readonly note: string;
  readonly influenceRole: InfluenceRole | null;
  /** Spec 13, C8: which versions of the related variable components the new `v1` goes with. */
  readonly compatibility?: readonly RelatedCompatibility[];
}

export interface RelatedCompatibility {
  readonly nodeId: EntityId;
  readonly versionIds: readonly EntityId[];
}

export interface ImpactNodeRef {
  readonly id: EntityId;
  readonly code: string;
  readonly name: string;
  readonly variability: Variability | null;
}

export interface VersionPair {
  readonly influencerVersionId: EntityId;
  readonly affectedVersionId: EntityId;
}

/** "The influencer drives the affected", with its compatibility matrix. A pair that is not listed is incompatible. */
export interface NodeImpact {
  readonly id: EntityId;
  readonly projectId: EntityId;
  readonly influencer: ImpactNodeRef;
  readonly affected: ImpactNodeRef;
  readonly description: string;
  readonly pairs: readonly VersionPair[];
  readonly version: number;
}

export type ResolutionStatus = 'selected' | 'choose' | 'conflict' | 'waiting' | 'invalid';

export interface VersionOption {
  readonly id: EntityId;
  readonly code: string;
  readonly number: number;
  readonly description: string;
  readonly available: boolean;
}

export interface ResolvedComponent {
  readonly nodeId: EntityId;
  readonly code: string;
  readonly name: string;
  readonly influenceRole: InfluenceRole | null;
  readonly status: ResolutionStatus;
  readonly versions: readonly VersionOption[];
  readonly selectedVersionId: EntityId | null;
  readonly automatic: boolean;
  readonly suggestedVersionId: EntityId | null;
  readonly blockers: readonly ImpactNodeRef[];
}

export interface Requirement {
  readonly materialId: EntityId;
  readonly code: string;
  readonly name: string;
  readonly required: number;
  readonly stock: number;
  readonly available: number;
  readonly reservable: number;
  readonly missing: number;
  readonly parts: readonly string[];
}

export interface UncheckedPart {
  readonly nodeId: EntityId;
  readonly code: string;
  readonly name: string;
}

export interface LevelWarning {
  readonly materialId: EntityId;
  readonly code: string;
  readonly name: string;
  readonly available: number;
  readonly minStock: number;
}

export interface ConfigurationPreview {
  readonly components: readonly ResolvedComponent[];
  readonly complete: boolean;
  readonly requirements: readonly Requirement[];
  readonly unchecked: readonly UncheckedPart[];
  readonly warnings: readonly LevelWarning[];
}

export interface ConfigurationSelection {
  readonly nodeId: EntityId;
  readonly versionId: EntityId;
}

export type ProductionOrderStatus = 'reserved' | 'in-production' | 'cancelled';

export const ORDER_STATUS_LABELS: Record<ProductionOrderStatus, string> = {
  reserved: 'محجوز',
  'in-production': 'قيد الإنتاج',
  cancelled: 'ملغى',
};

export interface Reservation {
  readonly materialId: EntityId;
  readonly code: string;
  readonly name: string;
  readonly required: number;
  readonly reserved: number;
  readonly consumed: number;
  readonly released: number;
  readonly hold: number;
  readonly missing: number;
  readonly stock: number;
  readonly available: number;
}

export interface ProductionOrder {
  readonly id: EntityId;
  readonly number: string;
  readonly projectId: EntityId;
  readonly projectCode: string;
  readonly modelId: EntityId;
  readonly modelCode: string;
  readonly modelName: string;
  readonly quantity: number;
  readonly contractRef: string;
  readonly contractDate: IsoDate;
  readonly status: ProductionOrderStatus;
  readonly reservations: readonly Reservation[];
  readonly shortages: readonly Reservation[];
  readonly warnings: readonly LevelWarning[];
  readonly unchecked: readonly UncheckedPart[];
  /** Only filled by the answer of "start production". */
  readonly serials: readonly string[];
  readonly version: number;
}

export interface ProductionOrderRow {
  readonly id: EntityId;
  readonly number: string;
  readonly projectId: EntityId;
  readonly projectCode: string;
  readonly modelCode: string;
  readonly quantity: number;
  readonly contractRef: string;
  readonly contractDate: IsoDate;
  readonly status: ProductionOrderStatus;
  readonly shortageCount: number;
}

export interface ContractDraft {
  readonly selections: readonly ConfigurationSelection[];
  readonly quantity: number;
  readonly name: string;
  readonly contractRef: string;
  readonly contractDate: IsoDate;
}

export interface ProductionUnit {
  readonly id: EntityId;
  readonly serial: string;
  readonly number: number;
  readonly status: string;
  readonly projectId: EntityId;
  readonly projectCode: string;
  readonly modelId: EntityId;
  readonly modelCode: string;
  readonly modelName: string;
  readonly productionOrderId: EntityId | null;
  readonly orderNumber: string | null;
}

export interface SerialPart {
  readonly code: string;
  readonly name: string;
  readonly quantity: number;
  readonly versionNumber: number | null;
  /** C16: `ATL144_v2_3` is version 2 of the camera in unit number 3. */
  readonly partCode: string;
}

export interface Paged<T> {
  readonly items: readonly T[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
}
