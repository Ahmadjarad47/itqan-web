import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { HttpTaskRepository } from './task.repository';

const dto = {
  id: 't1',
  number: 'T-001',
  kind: 'operation',
  title: '20 — قص',
  context: 'غلاف · ATL-1',
  projectId: 'p1',
  projectCode: 'ATL-1',
  nodeId: 'n1',
  nodeCode: 'ATL-1.1',
  nodeName: 'غلاف',
  operationId: 'o1',
  operationSequence: 20,
  purchaseId: null,
  purchaseNumber: null,
  purchaseStage: null,
  createdById: 'u1',
  createdByName: 'مدير المشروع',
  departmentId: 'd1',
  departmentName: 'التصنيع',
  assigneeId: 'e1',
  assigneeName: 'علي',
  startDate: '2026-11-01',
  endDate: '2026-11-05',
  status: 'sent',
  archived: false,
  seenByAssignee: false,
  rejectReason: null,
  targetQuantity: 5,
  createdAt: '2026-11-01T08:00:00Z',
  version: 3,
};

describe('HttpTaskRepository', () => {
  let repository: HttpTaskRepository;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    repository = TestBed.inject(HttpTaskRepository);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('maps the names the server sends with a task', async () => {
    const read = repository.get('t1');
    backend.expectOne('/api/v1/tasks/t1').flush(dto);
    const task = await read;
    expect(task).toMatchObject({
      context: 'غلاف · ATL-1',
      projectCode: 'ATL-1',
      nodeCode: 'ATL-1.1',
      nodeName: 'غلاف',
      operationSequence: 20,
      createdByName: 'مدير المشروع',
      assigneeName: 'علي',
      departmentName: 'التصنيع',
    });
    expect(task.purchaseNumber).toBeUndefined();
  });

  it('leaves the fields empty for a reply that carries none (an older server)', async () => {
    const { projectCode: _p, nodeName: _n, assigneeName: _a, ...bare } = dto;
    const read = repository.get('t1');
    backend.expectOne('/api/v1/tasks/t1').flush(bare);
    const task = await read;
    expect(task.projectCode).toBeUndefined();
    expect(task.nodeName).toBeUndefined();
    expect(task.assigneeName).toBeUndefined();
  });
});
