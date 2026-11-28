import { EnvironmentProviders, makeEnvironmentProviders, Provider } from '@angular/core';
import { Entity } from '@domain/models';
import {
  BomNodeRepository,
  CatalogOptionRepository,
  CustomFieldRepository,
  DepartmentRepository,
  EmployeeRepository,
  MaterialRepository,
  OperationRepository,
  ProgramRepository,
  ProjectModelRepository,
  ProjectRepository,
  PurchaseRepository,
  Repository,
  RequisitionRepository,
  RoleRepository,
  StockMovementRepository,
  SupplierRepository,
  TaskRepository,
  WarehouseRepository,
  WorkstationRepository,
} from '@domain/ports/repositories';
import { StorageHealth } from '@domain/ports/storage-health';
import { LocalStorageHealth, LocalStorageRepository } from './persistence/local-storage.repository';
import type { SeedData } from './seed/seed-data';

type RepositoryToken<T extends Entity> = abstract new () => Repository<T>;

function localRepository<T extends Entity>(
  token: RepositoryToken<T>,
  collection: keyof SeedData,
): Provider {
  return {
    provide: token,
    useFactory: () =>
      new LocalStorageRepository<T>(collection, () =>
        // The seed dataset is only downloaded the first time the browser has no data.
        import('./seed/seed-data').then((m) => m.seedData()[collection] as unknown as T[]),
      ),
  };
}

/** Binds every repository port to its browser-storage adapter. */
export function provideInfrastructure(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: StorageHealth, useClass: LocalStorageHealth },
    localRepository(ProjectRepository, 'projects'),
    localRepository(BomNodeRepository, 'nodes'),
    localRepository(MaterialRepository, 'materials'),
    localRepository(StockMovementRepository, 'movements'),
    localRepository(SupplierRepository, 'suppliers'),
    localRepository(PurchaseRepository, 'purchases'),
    localRepository(WorkstationRepository, 'workstations'),
    localRepository(OperationRepository, 'operations'),
    localRepository(DepartmentRepository, 'departments'),
    localRepository(EmployeeRepository, 'employees'),
    localRepository(TaskRepository, 'tasks'),
    localRepository(RoleRepository, 'roles'),
    localRepository(CustomFieldRepository, 'customFields'),
    localRepository(ProgramRepository, 'programs'),
    localRepository(ProjectModelRepository, 'models'),
    localRepository(WarehouseRepository, 'warehouses'),
    localRepository(CatalogOptionRepository, 'catalogOptions'),
    localRepository(RequisitionRepository, 'requisitions'),
  ]);
}
