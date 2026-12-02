import { IsoDate, PurchaseAward, PurchaseRequest, PurchaseStage, PurchaseStageKey, SupplierContact, SupplierQuote } from '../models';
import { diffDays } from './dates';

export interface StageDefinition {
  readonly key: PurchaseStageKey;
  readonly label: string;
  readonly hint: string;
  readonly icon: string;
}

/** Ordered status machine of the buy flow. */
export const PURCHASE_STAGES: readonly StageDefinition[] = [
  { key: 'technicalInfo', label: 'مشاركة المعلومات الفنية', hint: 'إرسال الملفات الفنية للموردين', icon: 'file' },
  { key: 'marketResearch', label: 'مرحلة البحث', hint: 'تحليل السوق وتحديد الموردين المحتملين', icon: 'search' },
  { key: 'rfqSent', label: 'طلب عروض الأسعار (RFQ)', hint: 'طلب عروض من موردين مختلفين', icon: 'send' },
  { key: 'optionsPresented', label: 'تقديم الخيارات', hint: 'قائمة مستندات العروض البديلة', icon: 'layers' },
  { key: 'mcdmDecision', label: 'قرار متعدد المعايير (MCDM)', hint: 'اختيار المورد عبر مصفوفة القرار', icon: 'scale' },
  { key: 'poCreated', label: 'فتح أمر الشراء (PO)', hint: 'إصدار أمر الشراء للمورد المعتمد', icon: 'clipboard' },
  { key: 'leadTime', label: 'وقت التسليم المقدر (ETA)', hint: 'متابعة موعد التوريد والتأخير', icon: 'clock' },
  { key: 'delivered', label: 'التسليم / قبول المستودع', hint: 'وصول الشحنة وقبولها مبدئياً', icon: 'truck' },
  { key: 'qualityControl', label: 'مراقبة الجودة', hint: 'فحص الجودة وتسجيل النتيجة', icon: 'shield' },
  { key: 'warehouseReceipt', label: 'الاستلام في المستودع', hint: 'إدخال المادة وفتح سجل المخزون', icon: 'warehouse' },
];

export function createPurchaseStages(): PurchaseStage[] {
  return PURCHASE_STAGES.map(({ key }) => ({ key, done: false, date: null, startDate: null, note: '', skipped: false, attachments: [] }));
}

export function stageDefinition(key: PurchaseStageKey): StageDefinition {
  return PURCHASE_STAGES.find((stage) => stage.key === key)!;
}

export function findStage(request: PurchaseRequest, key: PurchaseStageKey): PurchaseStage | undefined {
  return request.stages.find((stage) => stage.key === key);
}

export function isStageDone(request: PurchaseRequest, key: PurchaseStageKey): boolean {
  return findStage(request, key)?.done ?? false;
}

/** Index of the first open stage; equals the stage count when the flow is complete. */
/** What the flow's position is read from. */
export type PurchaseFlowState = Pick<PurchaseRequest, 'stages' | 'qualityResult'>;

export function currentStageIndex(request: PurchaseFlowState): number {
  const index = request.stages.findIndex((stage) => !stage.done);
  return index === -1 ? request.stages.length : index;
}

export function purchaseProgress(request: PurchaseFlowState): number {
  return (request.stages.filter((stage) => stage.done).length / PURCHASE_STAGES.length) * 100;
}

export function purchaseStatusLabel(request: PurchaseFlowState): string {
  const index = currentStageIndex(request);
  if (index >= PURCHASE_STAGES.length) return 'مكتمل ومستلم';
  if (request.qualityResult === 'failed' && PURCHASE_STAGES[index].key === 'warehouseReceipt') {
    return 'مرفوض بالجودة';
  }
  return PURCHASE_STAGES[index].label;
}

export interface Guard {
  readonly allowed: boolean;
  readonly reason?: string;
}

/** Stages advance strictly in order and can only be reopened from the end. */
export function canToggleStage(request: PurchaseRequest, key: PurchaseStageKey): Guard {
  const index = request.stages.findIndex((stage) => stage.key === key);
  const stage = request.stages[index];
  if (!stage) return { allowed: false };

  if (stage.done) {
    if (key === 'warehouseReceipt') return { allowed: false, reason: 'تم الاستلام وتحرّك المخزون، ولا يمكن إعادة فتح الطلب' };
    const next = request.stages[index + 1];
    return next?.done ? { allowed: false, reason: 'لا يمكن التراجع قبل إلغاء المراحل اللاحقة' } : { allowed: true };
  }
  if (index > 0 && !request.stages[index - 1].done) {
    return { allowed: false, reason: 'يجب إكمال المرحلة السابقة أولاً' };
  }
  if (key === 'marketResearch' && !stage.startDate) {
    return { allowed: false, reason: 'حدد تاريخ بداية البحث أولاً' };
  }
  if (key === 'rfqSent' && !request.contacts.length) {
    return { allowed: false, reason: 'سجّل مورداً واحداً على الأقل تم التواصل معه' };
  }
  if (key === 'optionsPresented' && !request.quotes.length) {
    return { allowed: false, reason: 'أدخل عرض سعر واحداً على الأقل' };
  }
  const reason = blocker(request, key);
  return reason ? { allowed: false, reason } : { allowed: true };
}

/** What a stage still needs when it is completed for real (not skipped); the server checks the same. */
function blocker(request: PurchaseRequest, key: PurchaseStageKey): string | null {
  const awards = request.awards;
  const open = (a: PurchaseAward) => !a.arrivedOn && !a.receivedOn;
  if (key === 'mcdmDecision' && !awards.length) return 'رسِّ الطلب على مورد واحد على الأقل';
  if (key === 'leadTime') {
    if (!awards.length ? !request.eta : awards.some((a) => !a.eta && open(a))) return 'حدد تاريخ التسليم المقدر لكل مورد';
  }
  if (key === 'delivered' && awards.some(open)) return 'سجّل تاريخ وصول كل ترسية';
  if (key === 'qualityControl') {
    if (!awards.length ? !request.qualityResult : awards.some((a) => !a.qualityResult && !a.receivedOn)) return 'سجّل نتيجة فحص الجودة لكل ترسية';
  }
  if (key === 'warehouseReceipt') {
    if (!awards.length) return 'لا ترسية على الطلب ولا يُستلم منه شيء. تخطَّ المرحلة لإغلاقه';
    if (awards.some((a) => !a.receivedOn)) return 'حوّل كل ترسية إلى المستودع، أو تخطَّ المرحلة';
  }
  return null;
}

/** Any stage can be skipped (it then needs none of its preconditions), in order and while open. */
export function canSkipStage(request: PurchaseRequest, key: PurchaseStageKey): Guard {
  const index = request.stages.findIndex((stage) => stage.key === key);
  const stage = request.stages[index];
  if (!stage || stage.done) return { allowed: false };
  if (index > 0 && !request.stages[index - 1].done) return { allowed: false, reason: 'يجب إكمال المرحلة السابقة أولاً' };
  return { allowed: true };
}

/**
 * Days spent searching the market for the item: from the research start until it was
 * completed, or until today while still running. Null when the search has not started.
 */
export function researchDays(request: PurchaseRequest, today: IsoDate): number | null {
  const stage = findStage(request, 'marketResearch');
  if (!stage?.startDate) return null;
  const end = stage.done && stage.date ? stage.date : today;
  return Math.max(0, diffDays(stage.startDate, end));
}

/** A contact whose expected reply date passed without a quotation. */
export function isContactOverdue(contact: SupplierContact, today: IsoDate): boolean {
  return !contact.replied && !!contact.expectedReplyDate && contact.expectedReplyDate < today;
}

/** Checks the numbers of a quotation (or of an edit to one) before they can reach stock costing. */
export function canSaveQuote(values: Partial<Pick<SupplierQuote, 'unitPrice' | 'shippingCost' | 'leadTimeDays'>>): Guard {
  const { unitPrice, shippingCost, leadTimeDays } = values;
  if (unitPrice !== undefined && !(Number.isFinite(unitPrice) && unitPrice > 0)) {
    return { allowed: false, reason: 'سعر الوحدة يجب أن يكون أكبر من صفر' };
  }
  if (shippingCost !== undefined && !(Number.isFinite(shippingCost) && shippingCost >= 0)) {
    return { allowed: false, reason: 'تكلفة الشحن لا يمكن أن تكون سالبة' };
  }
  if (leadTimeDays !== undefined && !(Number.isInteger(leadTimeDays) && leadTimeDays >= 0)) {
    return { allowed: false, reason: 'مدة التوريد عدد أيام صحيح غير سالب' };
  }
  return { allowed: true };
}

/** Total landed cost of the quantity the supplier offers. */
export function quoteTotal(quote: SupplierQuote): number {
  return quote.unitPrice * quote.offeredQuantity + (quote.shippingCost || 0);
}

/** Delay in days against the (revised) ETA (until delivery, or until today while still open). */
export function etaDelayDays(request: PurchaseRequest, today: IsoDate): number {
  const due = request.revisedEta ?? request.eta;
  if (!due) return 0;
  const delivered = findStage(request, 'delivered');
  const reference = delivered?.done && delivered.date ? delivered.date : today;
  return Math.max(0, diffDays(due, reference));
}

/** The quantity of a quote that is awarded, or 0. */
export function awardedQuantity(request: PurchaseRequest, quoteId: string): number {
  return request.awards.find((a) => a.quoteId === quoteId)?.quantity ?? 0;
}

/** Total value of what was awarded (price × quantity of each award). */
export function awardedValue(request: PurchaseRequest): number {
  return request.awards.reduce((sum, a) => sum + a.unitPrice * a.quantity, 0);
}

export function isIncoming(request: PurchaseRequest): boolean {
  return isStageDone(request, 'poCreated') && !isStageDone(request, 'delivered');
}

export function isAwaitingQuotes(request: PurchaseRequest): boolean {
  return isStageDone(request, 'rfqSent') && !isStageDone(request, 'optionsPresented');
}

export function isPurchaseCompleted(request: PurchaseRequest): boolean {
  return isStageDone(request, 'warehouseReceipt');
}
