import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { EnvironmentProviders, makeEnvironmentProviders, Provider } from '@angular/core';
import { AttachmentGateway } from '@domain/ports/attachment.gateway';
import { AuthGateway } from '@domain/ports/auth.gateway';
import { LiveGateway } from '@domain/ports/live.gateway';
import { SignalRLiveGateway } from './live/signalr-live.gateway';
import { HttpAttachmentGateway } from './http/files/attachment.gateway';
import { apiInterceptor } from './http/api.interceptor';
import { HttpAuthGateway } from './http/http-auth.gateway';
import { HttpDepartmentRepository } from './http/people/department.repository';
import { HttpEmployeeRepository } from './http/people/employee.repository';
import { HttpBomNodeRepository } from './http/bom/bom-node.repository';
import { HttpOperationRepository } from './http/production/operation.repository';
import { HttpWorkstationRepository } from './http/production/workstation.repository';
import { HttpCatalogOptionRepository } from './http/inventory/catalog-option.repository';
import { HttpMaterialRepository } from './http/inventory/material.repository';
import { HttpRequisitionRepository } from './http/inventory/requisition.repository';
import { HttpStockMovementRepository } from './http/inventory/stock-movement.repository';
import { HttpWarehouseRepository } from './http/inventory/warehouse.repository';
import { HttpPurchaseRepository } from './http/procurement/purchase.repository';
import { HttpSupplierRepository } from './http/procurement/supplier.repository';
import { HttpTaskRepository } from './http/tasks/task.repository';
import { HttpCustomFieldRepository } from './http/custom-fields/custom-field.repository';
import { HttpCustomValuesGateway } from './http/custom-fields/custom-values.gateway';
import { HttpRoleRepository } from './http/people/role.repository';
import { HttpCompanyRepository } from './http/organization/company.repository';
import { HttpProgramRepository } from './http/organization/program.repository';
import { HttpProjectModelRepository } from './http/organization/project-model.repository';
import { HttpProjectRepository } from './http/organization/project.repository';
import { Entity } from '@domain/models';
import {
  BomNodeRepository,
  CatalogOptionRepository,
  CompanyRepository,
  CustomValuesGateway,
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
import { LocalStorageRepository } from './persistence/local-storage.repository';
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
    provideHttpClient(withInterceptors([apiInterceptor])),
    { provide: AuthGateway, useExisting: HttpAuthGateway },
    { provide: LiveGateway, useExisting: SignalRLiveGateway },
    { provide: AttachmentGateway, useExisting: HttpAttachmentGateway },
    { provide: CompanyRepository, useExisting: HttpCompanyRepository },
    { provide: ProjectRepository, useExisting: HttpProjectRepository },
    { provide: BomNodeRepository, useExisting: HttpBomNodeRepository },
    { provide: MaterialRepository, useExisting: HttpMaterialRepository },
    { provide: StockMovementRepository, useExisting: HttpStockMovementRepository },
    { provide: SupplierRepository, useExisting: HttpSupplierRepository },
    { provide: PurchaseRepository, useExisting: HttpPurchaseRepository },
    { provide: WorkstationRepository, useExisting: HttpWorkstationRepository },
    { provide: OperationRepository, useExisting: HttpOperationRepository },
    { provide: DepartmentRepository, useExisting: HttpDepartmentRepository },
    { provide: EmployeeRepository, useExisting: HttpEmployeeRepository },
    { provide: TaskRepository, useExisting: HttpTaskRepository },
    { provide: RoleRepository, useExisting: HttpRoleRepository },
    { provide: CustomFieldRepository, useExisting: HttpCustomFieldRepository },
    { provide: CustomValuesGateway, useExisting: HttpCustomValuesGateway },
    { provide: ProgramRepository, useExisting: HttpProgramRepository },
    { provide: ProjectModelRepository, useExisting: HttpProjectModelRepository },
    { provide: WarehouseRepository, useExisting: HttpWarehouseRepository },
    { provide: CatalogOptionRepository, useExisting: HttpCatalogOptionRepository },
    { provide: RequisitionRepository, useExisting: HttpRequisitionRepository },
  ]);
}
