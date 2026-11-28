import { TestBed } from '@angular/core/testing';
import { StorageHealth } from '@domain/ports/storage-health';
import { createPurchaseStages } from '@domain/rules';
import { FakeStorageHealth, inMemoryRepositories, signInWith } from '../../testing/stores';
import { ProductionUseCase } from '../use-cases/production.use-case';
import { PurchaseWorkflowUseCase } from '../use-cases/purchase-workflow.use-case';
import { TaskWorkflowUseCase } from '../use-cases/task-workflow.use-case';
import { WarehouseUseCase } from '../use-cases/warehouse.use-case';
import { InventoryStore, NewMaterial } from './inventory.store';
import { NewPurchase, PurchaseStore } from './purchase.store';
import { RoutingStore } from './routing.store';
import { NewTask, TaskStore } from './task.store';
import { RequisitionStore } from './warehouse.store';

const A = { warehouseId: 'wh-a', shelfId: null };
const B = { warehouseId: 'wh-b', shelfId: null };
const card: Omit<NewMaterial, 'opening' | 'openingDate'> = {
  code: 'M-1', name: 'صاج', kind: 'raw', unit: 'pcs', unitCost: 5, minStock: 0, maxStock: 0,
  categoryId: null, natureId: null, costMethod: 'fifo', margin: { type: 'percent', value: 0 }, specFiles: [], notes: '',
};

function setup() {
  TestBed.configureTestingModule({ providers: inMemoryRepositories() });
  signInWith('inventory.manage');
  const inventory = TestBed.inject(InventoryStore);
  const health = TestBed.inject(StorageHealth) as FakeStorageHealth;
  const { id } = inventory.create({ ...card, opening: [{ ...A, quantity: 10, unitCost: 5 }] });
  const snapshot = () => [inventory.find(id)!.stock, inventory.movements().length];
  return { inventory, health, id, snapshot };
}

describe('opening balance date', () => {
  const create = (openingDate?: string) => {
    const { inventory } = setup();
    const material = inventory.create({ ...card, code: 'M-2', openingDate, opening: [{ ...A, quantity: 10, unitCost: 5 }] });
    const issue = (date: string) =>
      inventory.issue({ materialId: material.id, type: 'issue', ...A, quantity: 4, date, reference: 'old slip' });
    return { inventory, material, issue };
  };

  it('dates the opening movement as chosen, so older slips can be entered', () => {
    const { inventory, material, issue } = create('2026-01-01');
    expect(inventory.movements().find((m) => m.materialId === material.id)!.date).toBe('2026-01-01');
    expect(issue('2026-02-01')).toBeDefined();
  });

  it('still refuses an issue dated before the opening balance', () => {
    expect(create('2026-01-01').issue('2025-12-31')).toBeUndefined();
  });

  it('keeps today when no date is chosen', () => {
    expect(create().issue('2000-01-01')).toBeUndefined();
  });
});

describe('stock movements while changes cannot be saved', () => {
  const movement = (materialId: string) => ({ materialId, date: '2099-01-01', reference: 'r' });

  it('refuses receipt, issue, transfer, write-off and consumption', () => {
    const { inventory, health, id, snapshot } = setup();
    const flows = TestBed.inject(WarehouseUseCase);
    const before = snapshot();
    health.saving = false;
    const received = flows.receive({ ...movement(id), ...A, quantity: 1, unitCost: 5, source: 'other', documentNo: '' });
    inventory.issue({ ...movement(id), ...A, type: 'issue', quantity: 1 });
    const moved = flows.transfer({ ...movement(id), from: A, to: B, quantity: 1 });
    const wrote = flows.writeOff({ ...movement(id), ...A, type: 'writeoff', quantity: 1 });
    inventory.move(id, 'consumption', 1, 'c');
    expect([received.allowed, moved.allowed, wrote.allowed]).toEqual([false, false, false]);
    expect(snapshot()).toEqual(before);
  });

  it('keeps a requisition open', () => {
    const { health, id, snapshot } = setup();
    const requisitions = TestBed.inject(RequisitionStore);
    const rq = requisitions.create({
      origin: 'system', departmentId: null, requester: '', projectId: null, requestDate: '2026-01-01',
      dueDate: '2099-01-05', warehouseId: null, notes: '', lines: [{ materialId: id, quantity: 4, note: '' }],
    });
    const before = snapshot();
    health.saving = false;
    const line = { lineId: rq.lines[0].id, materialId: id, ...A, quantity: 4, sellPrice: null };
    expect(TestBed.inject(WarehouseUseCase).issueRequisition(rq.id, [line], '2099-01-01').allowed).toBe(false);
    expect([requisitions.find(rq.id)!.status, snapshot()]).toEqual(['new', before]);
  });

  it('leaves the warehouse receipt stage of a purchase open', () => {
    const { health, id } = setup();
    const purchases = TestBed.inject(PurchaseStore);
    const request = purchases.create({ title: 'x', projectId: null, nodeId: null, quantity: 5, unit: 'pcs', priority: 'normal', materialId: id } as unknown as NewPurchase);
    purchases.update(request.id, { qualityResult: 'passed', unitPrice: 5 });
    createPurchaseStages()
      .filter((s) => s.key !== 'warehouseReceipt')
      .forEach((s) => purchases.updateStage(request.id, s.key, { done: true }));
    health.saving = false;
    expect(TestBed.inject(PurchaseWorkflowUseCase).toggleStage(request.id, 'warehouseReceipt').allowed).toBe(false);
    expect(purchases.find(request.id)!.stages.at(-1)!.done).toBe(false);
  });

  function operation(materialId: string) {
    const routing = TestBed.inject(RoutingStore);
    const op = routing.createBlank('n-1');
    routing.update(op.id, { consumables: [{ materialId, quantity: 1 }] });
    return { routing, id: op.id };
  }

  it('does not complete an operation that still has consumables to deduct', () => {
    const { health, id } = setup();
    const op = operation(id);
    health.saving = false;
    TestBed.inject(ProductionUseCase).setCompleted(op.id, true);
    const stored = op.routing.find(op.id)!;
    expect([stored.completed, !!stored.consumablesPosted]).toEqual([false, false]);
  });

  it('does not complete the task of such an operation', () => {
    const { health, id } = setup();
    const op = operation(id);
    const tasks = TestBed.inject(TaskStore);
    const task = tasks.create({ kind: 'operation', nodeId: 'n-1', operationId: op.id, purchaseId: null, title: 't', targetQuantity: 1 } as unknown as NewTask);
    tasks.transition(task.id, 'accepted');
    tasks.transition(task.id, 'active');
    health.saving = false;
    expect(TestBed.inject(TaskWorkflowUseCase).complete(task.id)).toBe(false);
    expect(tasks.find(task.id)!.status).toBe('active');
  });

  it('does not close the purchase stage when the receipt itself is refused', () => {
    const { health, id } = setup();
    const purchases = TestBed.inject(PurchaseStore);
    const request = purchases.create({ title: 'x', projectId: null, nodeId: null, quantity: 5, unit: 'pcs', priority: 'normal', materialId: id } as unknown as NewPurchase);
    purchases.update(request.id, { qualityResult: 'passed' });
    purchases.updateStage(request.id, 'qualityControl', { done: true });
    // storage passes the first check and fails by the time the movement is recorded
    let checks = 0;
    health.isSaving = () => ++checks === 1;
    const result = TestBed.inject(WarehouseUseCase).receive({ ...movement(id), ...A, quantity: 5, unitCost: 5, source: 'supply', documentNo: '', purchaseId: request.id });
    expect(result.allowed).toBe(false);
    expect(purchases.find(request.id)!.stages.at(-1)!.done).toBe(false);
  });

  it('moves stock again once saving works', () => {
    const { health, id, snapshot } = setup();
    const flows = TestBed.inject(WarehouseUseCase);
    const input = { ...movement(id), from: A, to: B, quantity: 1 };
    health.saving = false;
    flows.transfer(input);
    health.saving = true;
    expect(flows.transfer(input).allowed).toBe(true);
    expect(snapshot()[0]).toBe(10);
  });
});
