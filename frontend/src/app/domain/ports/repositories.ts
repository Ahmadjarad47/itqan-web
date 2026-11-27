import {
  BomNode,
  CatalogOption,
  CustomFieldDefinition,
  Department,
  Employee,
  Entity,
  EntityId,
  Material,
  Program,
  Project,
  ProjectModel,
  PurchaseRequest,
  Requisition,
  Role,
  RoutingOperation,
  StockMovement,
  Supplier,
  WorkTask,
  Warehouse,
  Workstation,
} from '../models';

/**
 * Persistence port. Abstract classes double as Angular DI tokens, so the
 * application layer depends on these contracts and never on a storage technology.
 */
export abstract class Repository<T extends Entity> {
  abstract getAll(): Promise<T[]>;
  abstract save(entity: T): Promise<void>;
  abstract saveMany(entities: readonly T[]): Promise<void>;
  abstract remove(id: EntityId): Promise<void>;
}

/**
 * Server-backed contract: the server assigns ids and versions, so a create returns the saved record.
 */
export abstract class RemoteRepository<T extends Entity, TDraft = Omit<T, 'id' | 'version'>> {
  abstract getAll(): Promise<T[]>;
  abstract create(draft: TDraft): Promise<T>;
  abstract update(entity: T): Promise<T>;
  abstract delete(entity: T): Promise<void>;
}

export abstract class ProjectRepository extends Repository<Project> {}
export abstract class BomNodeRepository extends Repository<BomNode> {}
export abstract class MaterialRepository extends Repository<Material> {}
export abstract class StockMovementRepository extends Repository<StockMovement> {}
export abstract class SupplierRepository extends Repository<Supplier> {}
export abstract class PurchaseRepository extends Repository<PurchaseRequest> {}
export abstract class WorkstationRepository extends Repository<Workstation> {}
export abstract class OperationRepository extends Repository<RoutingOperation> {}
export abstract class DepartmentRepository extends RemoteRepository<Department> {}
export type EmployeeDraft = Omit<Employee, 'id' | 'version' | 'mustChangePassword'> & { readonly password: string };

export abstract class EmployeeRepository extends RemoteRepository<Employee, EmployeeDraft> {
  abstract setActive(employee: Employee, active: boolean): Promise<Employee>;
  abstract resetPassword(employee: Employee, newPassword: string): Promise<Employee>;
}
export abstract class TaskRepository extends Repository<WorkTask> {}
export interface RoleDraft {
  readonly name: string;
  readonly description: string;
  readonly color: string;
  /** Permissions are copied from this role when given, otherwise the role starts with dashboard.view only. */
  readonly copyFromRoleId?: EntityId;
}

export abstract class RoleRepository extends RemoteRepository<Role, RoleDraft> {
  abstract setPermissions(role: Role, permissions: readonly string[]): Promise<Role>;
}
export abstract class CustomFieldRepository extends Repository<CustomFieldDefinition> {}
export abstract class ProgramRepository extends Repository<Program> {}
export abstract class ProjectModelRepository extends Repository<ProjectModel> {}
export abstract class WarehouseRepository extends Repository<Warehouse> {}
export abstract class CatalogOptionRepository extends Repository<CatalogOption> {}
export abstract class RequisitionRepository extends Repository<Requisition> {}
