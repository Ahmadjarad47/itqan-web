import { TestBed } from '@angular/core/testing';
import { Supplier } from '@domain/models';
import { CustomValuesGateway, SupplierRepository } from '@domain/ports/repositories';
import { SupplierStore } from './supplier.store';

const supplier = (id: string): Supplier => ({ id, name: `supplier ${id}`, version: 1 }) as Supplier;

describe('SupplierStore', () => {
  let store: SupplierStore;
  let asked: string[][];

  beforeEach(() => {
    asked = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: CustomValuesGateway, useValue: {} },
        {
          provide: SupplierRepository,
          useValue: {
            getAll: async () => {
              throw new Error('the whole list must not be read');
            },
            byIds: async (ids: string[]) => {
              asked.push([...ids]);
              return ids.filter((id) => id !== 'gone').map(supplier);
            },
          },
        },
      ],
    });
    store = TestBed.inject(SupplierStore);
  });

  it('reads nothing at start-up', async () => {
    await store.load();
    expect(asked).toEqual([]);
    expect(store.all()).toEqual([]);
  });

  it('reads each missing supplier once, even when two screens ask at the same moment', async () => {
    await Promise.all([store.ensureMany(['a', 'b', null, 'a']), store.ensureMany(['b'])]);
    await store.ensureMany(['a', 'b']);
    expect(asked).toEqual([['a', 'b']]);
    expect(store.find('b')?.name).toBe('supplier b');
  });

  it('keeps the same list when the server knows none of the asked ids', async () => {
    const before = store.all();
    await store.ensureMany(['gone']);
    expect(store.all()).toBe(before);
  });

  it('reads the suppliers it holds again after a reconnect', async () => {
    await store.ensureMany(['a']);
    await store.load();
    expect(asked).toEqual([['a'], ['a']]);
    expect(store.find('a')).toBeDefined();
  });
});
