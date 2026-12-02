import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ToastService } from '@core/feedback/toast.service';
import { Workstation } from '@domain/models';
import { CustomValuesGateway, WorkstationDraft, WorkstationRepository } from '@domain/ports/repositories';
import { WorkstationStore } from './routing.store';

const station = (id: string, code: string): Workstation => ({ id, code, name: `محطة ${code}`, hourlyRate: 10, departmentId: 'd1', lineId: null, rates: [], version: 1 });

describe('WorkstationStore', () => {
  let store: WorkstationStore;
  let toast: ToastService;
  let rows: Workstation[];
  let refuseDelete: boolean;
  const updates: Workstation[] = [];

  beforeEach(async () => {
    rows = [station('w1', 'CNC-1')];
    refuseDelete = false;
    updates.length = 0;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        { provide: CustomValuesGateway, useValue: {} },
        {
          provide: WorkstationRepository,
          useValue: {
            getAll: async () => [...rows],
            get: async (id: string) => rows.find((r) => r.id === id)!,
            create: async (draft: WorkstationDraft) => {
              const saved: Workstation = { ...draft, rates: [], id: 'w2', version: 1 };
              rows.push(saved);
              return saved;
            },
            update: async (entity: Workstation) => {
              updates.push(entity);
              return { ...entity, version: (entity.version ?? 0) + 1 };
            },
            delete: async (entity: Workstation) => {
              if (refuseDelete) throw Object.assign(new Error('المحطة مستخدمة في عمليات'), { status: 422 });
              rows = rows.filter((r) => r.id !== entity.id);
            },
          },
        },
      ],
    });
    store = TestBed.inject(WorkstationStore);
    toast = TestBed.inject(ToastService);
    await store.load();
  });

  it('creates a workstation with the id the server gave', async () => {
    const saved = await store.create({ code: 'LATHE-2', name: 'مخرطة', hourlyRate: 25, departmentId: 'd1', lineId: null });
    expect(saved.id).toBe('w2');
    expect(store.sorted().map((w) => w.code)).toEqual(['CNC-1', 'LATHE-2']);
  });

  it('updates a workstation on screen and on the server', async () => {
    store.update('w1', { name: 'مخرطة CNC', lineId: 'l1' });
    expect(store.find('w1')).toMatchObject({ name: 'مخرطة CNC', lineId: 'l1' });
    await store.settled();
    expect(updates[0]).toMatchObject({ id: 'w1', name: 'مخرطة CNC', lineId: 'l1' });
    expect(store.find('w1')?.version).toBe(2);
  });

  it('removes a workstation', async () => {
    expect(await store.remove('w1')).toBe(true);
    expect(store.all()).toEqual([]);
  });

  it('shows the server message and keeps the workstation when the server refuses the delete', async () => {
    refuseDelete = true;
    expect(await store.remove('w1')).toBe(false);
    expect(store.find('w1')).toBeDefined();
    expect(toast.toasts().some((t) => t.message === 'المحطة مستخدمة في عمليات')).toBe(true);
  });
});
