import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { EnvironmentProviders, makeEnvironmentProviders, Provider } from '@angular/core';
import { AttachmentGateway } from '@domain/ports/attachment.gateway';
import { FileTypeGateway } from '@domain/ports/file-type.gateway';
import { FolderGateway } from '@domain/ports/folder.gateway';
import { AuthGateway } from '@domain/ports/auth.gateway';
import { InventoryReportsGateway } from '@domain/ports/inventory-reports.gateway';
import { OverviewGateway } from '@domain/ports/overview.gateway';
import { HttpOverviewGateway } from './http/overview/overview.gateway';
import { LiveGateway } from '@domain/ports/live.gateway';
import { HttpInventoryReportsGateway } from './http/inventory/inventory-reports.gateway';
import { SignalRLiveGateway } from './live/signalr-live.gateway';
import { HttpAttachmentGateway } from './http/files/attachment.gateway';
import { HttpFileTypeGateway } from './http/files/file-type.gateway';
import { HttpFolderGateway } from './http/files/folder.gateway';
import { HttpBranchReportGateway } from './http/bom/branch-report.gateway';
import { BranchReportGateway } from '@domain/ports/branch-report.gateway';
import { apiInterceptor } from './http/api.interceptor';
import { duplicatePostInterceptor } from './http/duplicate-post.interceptor';
import { maintenanceInterceptor } from './http/maintenance.interceptor';
import { AuditLogGateway } from '@domain/ports/audit-log.gateway';
import { BackupGateway } from '@domain/ports/backup.gateway';
import { HttpAuditLogGateway } from './http/system/audit-log.gateway';
import { HttpBackupGateway } from './http/system/backup.gateway';
import { HttpAuthGateway } from './http/http-auth.gateway';
import { HttpDepartmentRepository } from './http/people/department.repository';
import { HttpEmployeeRepository } from './http/people/employee.repository';
import { HttpBomNodeRepository } from './http/bom/bom-node.repository';
import { HttpOperationRepository } from './http/production/operation.repository';
import { HttpLineRepository } from './http/production/line.repository';
import { HttpStationOperationRepository } from './http/production/station-operation.repository';
import { HttpWorkstationRepository } from './http/production/workstation.repository';
import { ConfigurationGateway } from '@domain/ports/configuration.gateway';
import { ProductionReportsGateway } from '@domain/ports/production-reports.gateway';
import { HttpConfigurationGateway } from './http/production/configuration.gateway';
import { HttpProductionReportsGateway } from './http/production/production-reports.gateway';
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
import {
  BomNodeRepository,
  CatalogOptionRepository,
  CompanyRepository,
  CustomValuesGateway,
  CustomFieldRepository,
  DepartmentRepository,
  EmployeeRepository,
  LineRepository,
  MaterialRepository,
  OperationRepository,
  ProgramRepository,
  ProjectModelRepository,
  ProjectRepository,
  PurchaseRepository,
  RequisitionRepository,
  RoleRepository,
  StockMovementRepository,
  SupplierRepository,
  TaskRepository,
  WarehouseRepository,
  WorkstationRepository,
  StationOperationRepository,
} from '@domain/ports/repositories';

/** Binds every port to its REST/SignalR adapter. */
export function provideInfrastructure(): EnvironmentProviders {
  return makeEnvironmentProviders([
    // The duplicate guard first, so a joined click shares the whole call (token, renewal and all).
    provideHttpClient(withInterceptors([duplicatePostInterceptor, maintenanceInterceptor, apiInterceptor])),
    { provide: AuthGateway, useExisting: HttpAuthGateway },
    { provide: LiveGateway, useExisting: SignalRLiveGateway },
    { provide: ProductionReportsGateway, useExisting: HttpProductionReportsGateway },
    { provide: ConfigurationGateway, useExisting: HttpConfigurationGateway },
    { provide: InventoryReportsGateway, useExisting: HttpInventoryReportsGateway },
    { provide: OverviewGateway, useExisting: HttpOverviewGateway },
    { provide: AttachmentGateway, useExisting: HttpAttachmentGateway },
    { provide: FolderGateway, useExisting: HttpFolderGateway },
    { provide: FileTypeGateway, useExisting: HttpFileTypeGateway },
    { provide: BackupGateway, useExisting: HttpBackupGateway },
    { provide: AuditLogGateway, useExisting: HttpAuditLogGateway },
    { provide: BranchReportGateway, useExisting: HttpBranchReportGateway },
    { provide: CompanyRepository, useExisting: HttpCompanyRepository },
    { provide: ProjectRepository, useExisting: HttpProjectRepository },
    { provide: BomNodeRepository, useExisting: HttpBomNodeRepository },
    { provide: MaterialRepository, useExisting: HttpMaterialRepository },
    { provide: StockMovementRepository, useExisting: HttpStockMovementRepository },
    { provide: SupplierRepository, useExisting: HttpSupplierRepository },
    { provide: PurchaseRepository, useExisting: HttpPurchaseRepository },
    { provide: WorkstationRepository, useExisting: HttpWorkstationRepository },
    { provide: StationOperationRepository, useExisting: HttpStationOperationRepository },
    { provide: LineRepository, useExisting: HttpLineRepository },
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
