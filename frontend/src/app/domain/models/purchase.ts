import { HasCustomFields } from './custom-field';
import { Attachment } from './attachment';
import { Entity, EntityId, IsoDate, Unit } from './common';

export type PurchaseStageKey =
  | 'technicalInfo'
  | 'marketResearch'
  | 'rfqSent'
  | 'optionsPresented'
  | 'mcdmDecision'
  | 'poCreated'
  | 'leadTime'
  | 'delivered'
  | 'qualityControl'
  | 'warehouseReceipt';

export interface PurchaseStage {
  readonly key: PurchaseStageKey;
  readonly done: boolean;
  /** Completion date of the stage (for market research: the end of the search). */
  readonly date: IsoDate | null;
  /** When work on the stage started (used to measure the market-research duration). */
  readonly startDate: IsoDate | null;
  readonly note: string;
  /** Completed without its preconditions (spec 11, T7). */
  readonly skipped: boolean;
  readonly attachments: readonly Attachment[];
}

export type ContactChannel = 'email' | 'phone' | 'whatsapp' | 'visit' | 'portal' | 'other';

export const CONTACT_CHANNEL_LABELS: Record<ContactChannel, string> = {
  email: 'بريد إلكتروني',
  phone: 'اتصال هاتفي',
  whatsapp: 'واتساب',
  visit: 'زيارة',
  portal: 'منصة / موقع المورد',
  other: 'أخرى',
};

export const CONTACT_CHANNEL_ICONS: Record<ContactChannel, string> = {
  email: 'mail',
  phone: 'phone',
  whatsapp: 'message',
  visit: 'building',
  portal: 'external',
  other: 'more',
};

/** A supplier that was asked for a price quotation during the RFQ stage. */
export interface SupplierContact {
  readonly id: EntityId;
  /** RFQ-<year>-NNN, given by the server. */
  readonly rfqNumber: string;
  readonly supplierId: EntityId;
  readonly contactedAt: IsoDate;
  readonly channel: ContactChannel;
  /** Date the supplier is expected to reply with the price quotation. */
  readonly expectedReplyDate: IsoDate | null;
  readonly note: string;
  readonly replied: boolean;
}

export interface SupplierQuote {
  readonly id: EntityId;
  readonly supplierId: EntityId;
  readonly unitPrice: number;
  /** How much this supplier can deliver (the requested quantity unless told otherwise). */
  readonly offeredQuantity: number;
  readonly leadTimeDays: number;
  readonly note: string;
  readonly receivedAt: IsoDate | null;
  readonly channel: ContactChannel;
  /** Shipping / extra charges for the whole order. */
  readonly shippingCost: number;
  readonly paymentTerms: string;
  readonly warranty: string;
  readonly validUntil: IsoDate | null;
}

/** The share of a request given to one quote: its order, dates, arrival, quality check and receipt (spec 11). */
export interface PurchaseAward {
  readonly id: EntityId;
  readonly quoteId: EntityId;
  readonly supplierId: EntityId;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly poNumber: string | null;
  readonly poDate: IsoDate | null;
  readonly poNote: string;
  readonly eta: IsoDate | null;
  readonly revisedEta: IsoDate | null;
  /** Days the revised date is later than the planned one. */
  readonly etaDriftDays: number;
  readonly delayed: boolean;
  readonly arrivedOn: IsoDate | null;
  readonly arrivalNote: string;
  readonly qualityResult: QualityResult | null;
  readonly qualityDate: IsoDate | null;
  readonly qualityNote: string;
  readonly correctiveAction: string;
  /** Set once the goods went into stock; the award is then frozen. */
  readonly receivedOn: IsoDate | null;
}

export interface EtaRevision {
  readonly id: EntityId;
  readonly awardId: EntityId | null;
  readonly previousDate: IsoDate | null;
  readonly newDate: IsoDate | null;
  readonly reason: string;
  readonly changedAt: string;
}

export interface ComponentFile {
  readonly id: EntityId;
  readonly fileName: string;
  readonly size: number;
}

/** What the product tree says about a component request: its code, the product (project) name and the specification files. */
export interface PurchaseComponent {
  readonly code: string;
  readonly name: string;
  readonly productName: string;
  readonly specificationFiles: readonly ComponentFile[];
}

export interface McdmCriterion {
  readonly id: EntityId;
  readonly name: string;
  /** Relative weight in percent. */
  readonly weight: number;
}

export interface McdmMatrix {
  readonly criteria: readonly McdmCriterion[];
  /** scores[quoteId][criterionId] on a 1..10 scale. */
  readonly scores: Readonly<Record<EntityId, Readonly<Record<EntityId, number>>>>;
}

export type QualityResult = 'passed' | 'failed';

export type PurchasePriority = 'normal' | 'high' | 'urgent';

export const PRIORITY_LABELS: Record<PurchasePriority, string> = {
  normal: 'عادية',
  high: 'مرتفعة',
  urgent: 'عاجلة',
};

export interface PurchaseRequest extends Entity, HasCustomFields {
  readonly number: string;
  readonly title: string;
  /** Null for standalone purchases that are not linked to any project. */
  readonly projectId: EntityId | null;
  /** The project's code as the server sends it: shown when the reader may not open the project itself (no projects.view). */
  readonly projectCode?: string | null;
  readonly nodeId: EntityId | null;
  /** Product card for warehouse supply requests (طلب توريد للمستودعات). */
  readonly materialId: EntityId | null;
  /** Destination warehouse of a supply request. */
  readonly warehouseId: EntityId | null;
  readonly quantity: number;
  readonly unit: Unit;
  readonly priority: PurchasePriority;
  readonly supplierId: EntityId | null;
  readonly unitPrice: number | null;
  readonly stages: readonly PurchaseStage[];
  readonly contacts: readonly SupplierContact[];
  readonly quotes: readonly SupplierQuote[];
  readonly mcdm: McdmMatrix;
  /** The supplier shares; supplierId, unitPrice, eta, revisedEta and qualityResult above summarise them. */
  readonly awards: readonly PurchaseAward[];
  /** What the awards do not cover yet (0 without awards). */
  readonly uncoveredQuantity: number;
  readonly etaRevisions: readonly EtaRevision[];
  readonly component: PurchaseComponent | null;
  readonly companyName: string;
  readonly eta: IsoDate | null;
  readonly revisedEta: IsoDate | null;
  readonly qualityResult: QualityResult | null;
  readonly correctiveAction: string;
  readonly createdAt: IsoDate;
}
