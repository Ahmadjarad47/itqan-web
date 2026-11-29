import { TestBed } from '@angular/core/testing';
import { Supplier } from '@domain/models';
import { CustomValuesGateway, SupplierRepository } from '@domain/ports/repositories';
import { SupplierStore } from './supplier.store';

const supplier = (id: string, name: string, version = 1): Supplier => ({ id, name, version }) as Supplier;

describe('RemoteEntityStore after a refused change', () => {
  let store: SupplierStore;
  let server: Map<string, Supplier>;
  let listReads: number;

  beforeEach(async () => {
    // «far» is past what the start-up load reaches: a paged screen remembered it.
    server = new Map([
      ['s1', supplier('s1', 'first')],
      ['far', supplier('far', 'far away')],
    ]);
    listReads = 0;
    const refuse = async () => {
      throw Object.assign(new Error('stale'), { status: 412 });
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: CustomValuesGateway, useValue: {} },
        {
          provide: SupplierRepository,
          useValue: {
            getAll: async () => {
              listReads++;
              return [server.get('s1')!];
            },
            get: async (id: string) => {
              const found = server.get(id);
              if (!found) throw Object.assign(new Error('not found'), { status: 404 });
              return found;
            },
            update: refuse,
            delete: refuse,
          },
        },
      ],
    });
    store = TestBed.inject(SupplierStore);
    await store.load();
    store.remember([server.get('far')!]);
    listReads = 0;
  });

  it('keeps a record remembered past the start-up list and shows the server copy of it', async () => {
    server.set('far', supplier('far', 'renamed by someone else', 2));
    store.update('far', { name: 'mine' });
    await store.settled();
    expect(store.find('far')).toMatchObject({ name: 'renamed by someone else', version: 2 });
    expect(listReads).toBe(0);
  });

  it('drops the record when the server no longer has it', async () => {
    server.delete('far');
    store.update('far', { name: 'mine' });
    await store.settled();
    expect(store.find('far')).toBeUndefined();
    expect(store.find('s1')).toBeDefined();
  });

  it('puts a record back when the server refuses to delete it', async () => {
    expect(await store.remove('far')).toBe(false);
    expect(store.find('far')?.name).toBe('far away');
    expect(listReads).toBe(0);
  });
});
