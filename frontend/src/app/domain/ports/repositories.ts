import {
  BomNode,
  CatalogOption,
  CompanyProfile,
  Discipline,
  CustomFieldDefinition,
  Department,
  Employee,
  Entity,
  EntityId,
  Material,
  MaterialAssignment,
  Program,
  Project,
  ProjectModel,
  PurchaseRequest,
  Requisition,
  Role,
  SerialUnitStatus,
  RoutingOperation,
  StockMovement,
  Supplier,
  Unit,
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

export type ProjectDraft = Pick<Project, 'code' | 'name' | 'customer' | 'programId' | 'productionQuantity' | 'dueDate'> & {
  /** Discipline and description of the project's level 0 node, which the server creates with it. */
  readonly discipline: Discipline;
  readonly description: string;
};

export abstract class ProjectRepository extends RemoteRepository<Project, ProjectDraft> {}
export interface BomNodeDraft {
  readonly parentId: EntityId;
  /** Left empty, the server suggests the next code. */
  readonly code: string;
  readonly name: string;
  readonly description: string;
  readonly discipline: Discipline;
  readonly ownerId: EntityId | null;
  readonly quantity: number;
  readonly unit: Unit;
}

export abstract class BomNodeRepository extends RemoteRepository<BomNode, BomNodeDraft> {
  /** Reads one component in full (the tree list leaves out description, materials and custom fields). */
  abstract get(id: EntityId): Promise<BomNode>;
  /** Saves only the fields in `changes`, on top of the server's current copy. */
  abstract updateFields(node: BomNode, changes: Partial<BomNode>): Promise<BomNode>;
  abstract setMaterials(node: BomNode, materials: readonly MaterialAssignment[]): Promise<BomNode>;
}
export abstract class MaterialRepository extends Repository<Material> {}
export abstract class StockMovementRepository extends Repository<StockMovement> {}
export abstract class SupplierRepository extends Repository<Supplier> {}
export abstract class PurchaseRepository extends Repository<PurchaseRequest> {}
export abstract class WorkstationRepository extends RemoteRepository<Workstation> {}
export interface OperationDraft {
  /** The component whose route the operation joins; the server fills the rest with the new-operation defaults. */
  readonly nodeId: EntityId;
}

export abstract class OperationRepository extends RemoteRepository<RoutingOperation, OperationDraft> {
  abstract get(id: EntityId): Promise<RoutingOperation>;
  abstract forNode(nodeId: EntityId): Promise<RoutingOperation[]>;
  /** Saves only the fields in `changes`, on top of the server's current copy (planning, progress, completion and quality are separate endpoints). */
  abstract updateFields(op: RoutingOperation, changes: Partial<RoutingOperation>): Promise<RoutingOperation>;
}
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
export abstract class ProgramRepository extends RemoteRepository<Program, Pick<Program, 'code' | 'name' | 'description'>> {}
export interface ProjectModelDraft {
  readonly projectId: EntityId;
  /** Left empty, the server suggests the next code (project code + running number). */
  readonly code: string;
  readonly name: string;
  readonly description: string;
}

export abstract class ProjectModelRepository extends RemoteRepository<ProjectModel, ProjectModelDraft> {
  abstract addUnits(model: ProjectModel, count: number): Promise<ProjectModel>;
  abstract updateUnit(model: ProjectModel, unitId: EntityId, status: SerialUnitStatus, note: string): Promise<ProjectModel>;
  abstract removeUnit(model: ProjectModel, unitId: EntityId): Promise<ProjectModel>;
}

/** The company at the root of the hierarchy (one record). */
export abstract class CompanyRepository {
  abstract get(): Promise<CompanyProfile & { readonly version: number }>;
  abstract save(profile: CompanyProfile, version: number): Promise<CompanyProfile & { readonly version: number }>;
}
export abstract class WarehouseRepository extends Repository<Warehouse> {}
export abstract class CatalogOptionRepository extends Repository<CatalogOption> {}
export abstract class RequisitionRepository extends Repository<Requisition> {}
