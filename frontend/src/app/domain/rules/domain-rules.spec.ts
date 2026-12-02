import { BomNode, CustomFieldDefinition, formatCustomValue, Material, missingRequiredFields, PurchaseAward, PurchaseRequest, RoutingOperation, Workstation } from '../models';
import { BomTree } from './bom-tree';
import { evaluateMcdm } from './mcdm';
import { awardedQuantity, awardedValue, canSkipStage, canToggleStage, createPurchaseStages, currentStageIndex, etaDelayDays, isContactOverdue, researchDays } from './purchase-flow';

const node = (id: string, parentId: string | null, extra: Partial<BomNode> = {}): BomNode => ({
  id,
  projectId: 'p',
  parentId,
  code: id,
  name: id,
  description: '',
  discipline: 'mechanical',
  ownerId: null,
  quantity: 1,
  unit: 'pcs',
  image: null,
  decision: 'make',
  purchaseUnitPrice: null,
  attachments: [],
  materials: [],
  createdAt: '2026-01-01',
  ...extra,
});

const op = (nodeId: string, extra: Partial<RoutingOperation> = {}): RoutingOperation => ({
  id: `op-${nodeId}`,
  nodeId,
  sequence: 10,
  name: 'op',
  description: '',
  location: 'internal',
  subcontractor: '',
  externalUnitCost: 0,
  workstationId: 'ws',
  departmentId: null,
  companyHourlyRate: 0,
  costMode: 'hourly',
  lumpUnitCost: 0,
  machineHourlyRate: 60,
  workerHourlyRate: 0,
  groupId: null,
  inputs: [],
  earliestStart: '2026-01-01',
  latestFinish: '2026-01-02',
  plannedHours: 1,
  actualHours: 0,
  setupMinutes: 60,
  runMinutesPerUnit: 30,
  consumables: [],
  instructions: '',
  completed: false,
  onTime: true,
  actualFinish: null,
  delayReason: '',
  progressMode: 'percent',
  progressPercent: 0,
  completedQuantity: 0,
  qcStatus: 'pending',
  qcNote: '',
  reworkSequence: null,
  consumablesPosted: false,
  ...extra,
});

const steel: Material = {
  id: 'm',
  code: 'M',
  name: 'steel',
  kind: 'raw',
  unit: 'kg',
  unitCost: 2,
  stock: 0,
  minStock: 0,
  maxStock: 0,
  categoryId: null,
  natureId: null,
  costMethod: 'average',
  margin: { type: 'percent', value: 0 },
  locations: [],
  specFiles: [],
  notes: '',
  createdAt: '2026-01-01',
};

const workstation: Workstation = { id: 'ws', code: 'WS', name: 'ws', hourlyRate: 60, departmentId: 'd', lineId: null, rates: [] };

describe('BomTree', () => {
  it('derives unlimited levels and cumulative quantities', () => {
    const tree = new BomTree([
      node('root', null),
      node('a', 'root', { quantity: 2 }),
      node('b', 'a', { quantity: 3 }),
      node('c', 'b', { quantity: 4 }),
    ]);
    expect(tree.level('c')).toBe(3);
    expect(tree.quantityPerEndProduct('c')).toBe(24);
    expect(tree.path('c').map((n) => n.id)).toEqual(['root', 'a', 'b', 'c']);
  });
});

describe('purchase flow', () => {
  const request = (done: number, extra: Partial<PurchaseRequest> = {}): PurchaseRequest => ({
    id: 'r',
    number: 'PR-1',
    title: 't',
    projectId: null,
    nodeId: null,
    materialId: null,
    warehouseId: null,
    quantity: 1,
    unit: 'pcs',
    priority: 'normal',
    supplierId: null,
    unitPrice: null,
    stages: createPurchaseStages().map((s, i) => ({ ...s, done: i < done })),
    contacts: [],
    quotes: [],
    mcdm: { criteria: [], scores: {} },
    awards: [],
    uncoveredQuantity: 0,
    etaRevisions: [],
    component: null,
    companyName: '',
    eta: null,
    revisedEta: null,
    qualityResult: null,
    correctiveAction: '',
    createdAt: '2026-01-01',
    ...extra,
  });

  it('advances strictly in order', () => {
    expect(canToggleStage(request(0), 'marketResearch').allowed).toBe(false);
    expect(currentStageIndex(request(3))).toBe(3);
  });

  it('requires a research start date and measures the search duration', () => {
    const open = request(1);
    expect(canToggleStage(open, 'marketResearch').allowed).toBe(false);
    const started = request(1, {
      stages: open.stages.map((s) => (s.key === 'marketResearch' ? { ...s, startDate: '2026-01-01' } : s)),
    });
    expect(canToggleStage(started, 'marketResearch').allowed).toBe(true);
    expect(researchDays(started, '2026-01-06')).toBe(5);
    const finished = request(2, {
      stages: started.stages.map((s) => (s.key === 'marketResearch' ? { ...s, done: true, date: '2026-01-04' } : s)),
    });
    expect(researchDays(finished, '2026-02-01')).toBe(3);
    expect(researchDays(request(0), '2026-01-06')).toBeNull();
  });

  it('requires a supplier contact before closing the RFQ stage', () => {
    expect(canToggleStage(request(2), 'rfqSent').allowed).toBe(false);
    const contact = { id: 'c', rfqNumber: 'RFQ-2026-001', supplierId: 's', contactedAt: '2026-01-01', channel: 'email' as const, expectedReplyDate: '2026-01-03', note: '', replied: false };
    expect(canToggleStage(request(2, { contacts: [contact] }), 'rfqSent').allowed).toBe(true);
    expect(isContactOverdue(contact, '2026-01-05')).toBe(true);
    expect(isContactOverdue({ ...contact, replied: true }, '2026-01-05')).toBe(false);
  });

  const award = (extra: Partial<PurchaseAward> = {}): PurchaseAward => ({
    id: 'a1',
    quoteId: 'q1',
    supplierId: 's1',
    quantity: 1,
    unitPrice: 10,
    poNumber: null,
    poDate: null,
    poNote: '',
    eta: null,
    revisedEta: null,
    etaDriftDays: 0,
    delayed: false,
    arrivedOn: null,
    arrivalNote: '',
    qualityResult: null,
    qualityDate: null,
    qualityNote: '',
    correctiveAction: '',
    receivedOn: null,
    ...extra,
  });

  it('needs an award before the decision stage and one transfer per award before the receipt', () => {
    expect(canToggleStage(request(4), 'mcdmDecision').allowed).toBe(false);
    expect(canToggleStage(request(4, { awards: [award()] }), 'mcdmDecision').allowed).toBe(true);

    expect(canToggleStage(request(9), 'warehouseReceipt').allowed).toBe(false); // nothing awarded: skip it instead
    expect(canToggleStage(request(9, { awards: [award()] }), 'warehouseReceipt').allowed).toBe(false);
    expect(canToggleStage(request(9, { awards: [award({ receivedOn: '2026-01-05' })] }), 'warehouseReceipt').allowed).toBe(true);
  });

  it('checks the dates, arrival and quality of every award', () => {
    const two = [award({ id: 'a1', eta: '2026-01-10' }), award({ id: 'a2' })];
    expect(canToggleStage(request(6, { awards: two }), 'leadTime').allowed).toBe(false);
    expect(canToggleStage(request(6, { awards: [two[0], { ...two[1], arrivedOn: '2026-01-02' }] }), 'leadTime').allowed).toBe(true);
    expect(canToggleStage(request(7, { awards: [award({ arrivedOn: '2026-01-02' }), award({ id: 'a2' })] }), 'delivered').allowed).toBe(false);
    expect(canToggleStage(request(8, { awards: [award({ qualityResult: 'passed' }), award({ id: 'a2' })] }), 'qualityControl').allowed).toBe(false);
  });

  it('lets any stage be skipped, in order, and never a done one', () => {
    expect(canSkipStage(request(0), 'technicalInfo').allowed).toBe(true);
    expect(canSkipStage(request(0), 'rfqSent').allowed).toBe(false);
    expect(canSkipStage(request(3), 'mcdmDecision').allowed).toBe(false); // the stage before it is still open
    expect(canSkipStage(request(4), 'mcdmDecision').allowed).toBe(true); // no award needed when skipped
    expect(canSkipStage(request(9), 'warehouseReceipt').allowed).toBe(true);
  });

  it('keeps a received request closed', () => {
    expect(canToggleStage(request(10), 'warehouseReceipt').allowed).toBe(false);
  });

  it('tracks delay against the revised ETA when there is one', () => {
    expect(etaDelayDays(request(7, { eta: '2026-01-10' }), '2026-01-14')).toBe(4);
    expect(etaDelayDays(request(7, { eta: '2026-01-10' }), '2026-01-08')).toBe(0);
    expect(etaDelayDays(request(7, { eta: '2026-01-10', revisedEta: '2026-01-13' }), '2026-01-14')).toBe(1);
  });

  it('prices an award by what was awarded', () => {
    const split = request(5, { awards: [award({ quantity: 6, unitPrice: 10 }), award({ id: 'a2', quoteId: 'q2', quantity: 4, unitPrice: 20 })] });
    expect(awardedValue(split)).toBe(140);
    expect(awardedQuantity(split, 'q1')).toBe(6);
    expect(awardedQuantity(split, 'none')).toBe(0);
  });
});

const QUOTE = {
  unitPrice: 1,
  offeredQuantity: 1,
  leadTimeDays: 1,
  note: '',
  receivedAt: null,
  channel: 'email' as const,
  shippingCost: 0,
  paymentTerms: '',
  warranty: '',
  validUntil: null,
};

describe('evaluateMcdm', () => {
  it('ranks quotes by weighted score', () => {
    const quotes = [
      { ...QUOTE, id: 'q1', supplierId: 's1' },
      { ...QUOTE, id: 'q2', supplierId: 's2' },
    ];
    const result = evaluateMcdm(
      {
        criteria: [
          { id: 'price', name: 'price', weight: 70 },
          { id: 'quality', name: 'quality', weight: 30 },
        ],
        scores: { q1: { price: 10, quality: 0 }, q2: { price: 0, quality: 10 } },
      },
      quotes,
    );
    expect(result.find((r) => r.quoteId === 'q1')).toEqual({ quoteId: 'q1', score: 70, rank: 1 });
    expect(result.find((r) => r.quoteId === 'q2')?.rank).toBe(2);
  });
});

describe('custom fields', () => {
  const definition = (extra: Partial<CustomFieldDefinition>): CustomFieldDefinition => ({
    id: 'f',
    entity: 'bomNode',
    label: 'الوزن',
    type: 'number',
    required: true,
    options: [],
    placeholder: '',
    unit: 'كغ',
    order: 1,
    active: true,
    showInList: false,
    ...extra,
  });

  it('reports only active required fields without a value', () => {
    const fields = [definition({}), definition({ id: 'g', label: 'معطّل', active: false }), definition({ id: 'h', label: 'اختياري', required: false })];
    expect(missingRequiredFields(fields, {})).toEqual(['الوزن']);
    expect(missingRequiredFields(fields, { f: 12 })).toEqual([]);
    expect(missingRequiredFields([definition({ type: 'multiselect' })], { f: [] })).toEqual(['الوزن']);
  });

  it('formats values by type', () => {
    expect(formatCustomValue(definition({}), 12)).toBe('12 كغ');
    expect(formatCustomValue(definition({ type: 'checkbox', unit: '' }), true)).toBe('نعم');
    expect(formatCustomValue(definition({ type: 'multiselect', unit: '' }), ['أ', 'ب'])).toBe('أ، ب');
    expect(formatCustomValue(definition({}), null)).toBe('—');
  });
});
