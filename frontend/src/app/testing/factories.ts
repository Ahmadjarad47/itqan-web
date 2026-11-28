import { WorkTask } from '@domain/models';

/** A task as the front end holds it; tests override what they care about. */
export function makeTask(overrides: Partial<WorkTask> = {}): WorkTask {
  return {
    id: 't1',
    number: 'T-001',
    kind: 'custom',
    projectId: null,
    nodeId: null,
    operationId: null,
    purchaseId: null,
    purchaseStage: null,
    title: '',
    description: '',
    createdById: null,
    messages: [],
    chatReadAt: {},
    departmentId: 'd1',
    assigneeId: 'e1',
    start: '2026-11-01',
    end: '2026-11-05',
    notes: '',
    status: 'sent',
    archived: false,
    seenByAssignee: false,
    rejectReason: null,
    rejectNote: '',
    targetQuantity: 1,
    progress: [],
    history: [],
    createdAt: '2026-11-01T08:00:00Z',
    version: 1,
    ...overrides,
  };
}
