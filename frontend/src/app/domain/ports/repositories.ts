import type { EmployeeFilter, EmployeeListPage } from './employee-list';
import { ProjectCardFilter, ProjectCardPage } from './project-cards';
import { PurchaseListFilter, PurchaseListPage, PurchaseSummary } from './purchase-list';
import { RequisitionFilter, RequisitionPage } from './requisition-board';
import { SupplierFilter, SupplierListPage } from './supplier-list';
import { DepartmentTaskReport, ManagedTaskPage, NodeTaskCount, NodeTaskPage, TaskPage, TaskTab } from './task-board';
import { ShelfUsage, WarehouseStockFilter, WarehouseStockPage } from './warehouse-stock';
import {
  Attachment,
  BomNode,
  CatalogOption,
  CompanyProfile,
  CustomFieldDefinition,
  CustomFieldEntity,
  CustomFieldValue,
  Department,
  Discipline,
  Employee,
  Entity,
  EntityId,
  IsoDate,
  Material,
  MaterialAssignment,
  McdmMatrix,
  Program,
  ProductionCopyDraft,
  ProductionCopyPreview,
  ProductionCopyResult,
  Project,
  ProjectModel,
  PurchaseRequest,
  PurchaseStageKey,
  QualityResult,
  ReceiptSource,
  RejectReason,
  Requisition,
  RequisitionLine,
  RequisitionStatus,
  Role,
  RoutingOperation,
  OperationGroup,
  ProductionLine,
  LineStation,
  LineStationPick,
  StationOperation,
  StationOperationDraft,
  LineDraft,
  WorkstationDraft,
  SerialUnitStatus,
  Shelf,
  StockLocation,
  StockMovement,
  StockMovementType,
  Supplier,
  SupplierContact,
  SupplierQuote,
  TaskMessage,
  Unit,
  Warehouse,
  WorkTask,
  Workstation,
} from '../models';
import { MovementFilter, MovementGroup, MovementGrouping, MovementPage, MovementRow, MovementTotals } from './stock-movements';

/**
 * Server-backed contract: the server assigns ids and versions, so a create returns the saved record.
 */
export abstract class RemoteRepository<T extends Entity, TDraft = Omit<T, 'id' | 'version'>> {
  abstract getAll(): Promise<T[]>;
  /** Reads one record in full. */
  abstract get(id: EntityId): Promise<T>;
  abstract create(draft: TDraft): Promise<T>;
  abstract update(entity: T): Promise<T>;
  abstract delete(entity: T): Promise<void>;
}

export type ProjectDraft = Pick<Project, 'code' | 'name' | 'customer' | 'programId' | 'productionQuantity' | 'dueDate'> & {
  /** Discipline and description of the project's level 0 node, which the server creates with it. */
  readonly discipline: Discipline;
  readonly description: string;
};

export abstract class ProjectRepository extends RemoteRepository<Project, ProjectDraft> {
  /** One page of project cards by code, with their tree's figures and the counts per program. */
  abstract cards(filter: ProjectCardFilter, page: number, pageSize: number): Promise<ProjectCardPage>;
  /** Part 19: dry run of sending a template to production. Saves nothing. */
  abstract previewProductionCopy(templateId: EntityId, code: string): Promise<ProductionCopyPreview>;
  /** Part 19: copies the whole template into a new production project. */
  abstract createProductionCopy(templateId: EntityId, draft: ProductionCopyDraft): Promise<ProductionCopyResult>;
}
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
  /** The whole tree of one project. */
  abstract forProject(projectId: EntityId): Promise<BomNode[]>;
  /** Saves only the fields in `changes`, on top of the server's current copy. */
  abstract updateFields(node: BomNode, changes: Partial<BomNode>): Promise<BomNode>;
  abstract setMaterials(node: BomNode, materials: readonly MaterialAssignment[]): Promise<BomNode>;
  /** Replaces the component's picture. */
  abstract setImage(node: BomNode, picture: Blob): Promise<BomNode>;
  abstract removeImage(node: BomNode): Promise<BomNode>;
  /** The picture's bytes. */
  abstract imageBlob(nodeId: EntityId): Promise<Blob>;
}
export type MaterialDraft = Omit<Material, 'id' | 'stock' | 'locations' | 'createdAt' | 'version'> & {
  /** Opening quantities per location, each with its own purchase price. */
  readonly opening?: readonly (StockLocation & { unitCost: number; expiryDate?: IsoDate | null })[];
  /** Designated storage places without stock. */
  readonly storage?: readonly Pick<StockLocation, 'warehouseId' | 'shelfId'>[];
};

export type MaterialSort = 'code' | '-code' | 'name' | '-name' | 'stock' | '-stock' | 'value' | '-value';

/** What the server filters and sorts the cards by. Empty text means no filter. */
export interface MaterialFilter {
  readonly q: string;
  readonly categoryId: string;
  readonly natureId: string;
  readonly warehouseId: string;
  readonly level: '' | 'empty' | 'low' | 'ok' | 'over';
  readonly sort: MaterialSort;
}

/** Figures over every card, computed by the server. */
export interface MaterialSummary {
  readonly cards: number;
  readonly stockValue: number;
  readonly belowMinimum: number;
  readonly aboveMaximum: number;
  readonly zeroStock: number;
  /** Cards per category or nature id. */
  readonly optionUsage: ReadonlyMap<EntityId, number>;
}

export abstract class MaterialRepository extends RemoteRepository<Material, MaterialDraft> {
  /** One page of cards, in full, as the server filters and sorts them. */
  abstract list(filter: MaterialFilter, page: number, pageSize: number): Promise<{ items: Material[]; page: number; pageSize: number; total: number }>;
  abstract summary(): Promise<MaterialSummary>;
  /** The card with exactly this code, if any. */
  abstract byCode(code: string): Promise<Material | undefined>;
  /** The first free code for a new card of this category and nature. */
  abstract suggestedCode(categoryId: EntityId | null, natureId: EntityId | null): Promise<string>;
  abstract addLocation(material: Material, warehouseId: EntityId, shelfId: EntityId | null): Promise<Material>;
  abstract removeLocation(material: Material, warehouseId: EntityId, shelfId: EntityId | null): Promise<Material>;
}
export interface ReceiptInput {
  readonly materialId: EntityId;
  readonly warehouseId: EntityId;
  readonly shelfId: EntityId | null;
  readonly quantity: number;
  readonly unitCost: number;
  readonly date: IsoDate;
  readonly source: ReceiptSource;
  readonly documentNo: string;
  readonly reference?: string;
  readonly supplierId?: EntityId | null;
  readonly purchaseId?: EntityId | null;
  readonly expiryDate?: IsoDate | null;
  readonly attachments?: readonly Attachment[];
}

export interface IssueInput {
  readonly materialId: EntityId;
  readonly type: Extract<StockMovementType, 'issue' | 'writeoff' | 'consumption'>;
  /** Null takes the quantity from the fullest locations. */
  readonly warehouseId: EntityId | null;
  readonly shelfId: EntityId | null;
  readonly quantity: number;
  readonly date: IsoDate;
  readonly reference: string;
  readonly documentNo?: string;
  readonly sellPrice?: number | null;
  readonly requisitionId?: EntityId | null;
}

export interface TransferInput {
  readonly materialId: EntityId;
  readonly from: Pick<StockLocation, 'warehouseId' | 'shelfId'>;
  readonly to: Pick<StockLocation, 'warehouseId' | 'shelfId'>;
  readonly quantity: number;
  readonly date: IsoDate;
  readonly reference: string;
}

/** A stock count: the quantity found at one place. The server posts the difference from the system quantity. */
export interface AdjustmentInput {
  readonly materialId: EntityId;
  readonly warehouseId: EntityId;
  readonly shelfId: EntityId | null;
  readonly countedQuantity: number;
  readonly date: IsoDate;
  readonly reference: string;
}

/** What a stock operation recorded, and the card's stock and unit cost after it. */
export interface StockPosted {
  readonly materialId: EntityId;
  readonly stock: number;
  readonly unitCost: number;
  readonly movements: readonly StockMovement[];
}

/** The movement log is read from the server; movements are only created through these operations. */
export abstract class StockMovementRepository {
  /** One page, newest first. */
  abstract list(filter: MovementFilter, page: number, pageSize: number): Promise<MovementPage<MovementRow>>;
  abstract groups(filter: MovementFilter, by: MovementGrouping, page: number, pageSize: number): Promise<MovementPage<MovementGroup>>;
  abstract totals(filter: MovementFilter): Promise<MovementTotals>;
  abstract receive(input: ReceiptInput): Promise<StockPosted>;
  abstract issue(input: IssueInput): Promise<StockPosted>;
  abstract transfer(input: TransferInput): Promise<StockPosted>;
  abstract adjust(input: AdjustmentInput): Promise<StockPosted>;
}
export abstract class SupplierRepository extends RemoteRepository<Supplier> {
  /** One page by name, as the server searches them. */
  abstract list(filter: SupplierFilter, page: number, pageSize: number): Promise<SupplierListPage>;
  /** The suppliers with these ids; unknown ids are left out. */
  abstract byIds(ids: readonly EntityId[]): Promise<Supplier[]>;
}
/**
 * A standalone or supply request, or the request of a component decided «buy» (`nodeId`: the title, quantity and unit then come from the
 * product tree). `note` is kept on the first stage.
 */
export type PurchaseDraft = Pick<PurchaseRequest, 'title' | 'quantity' | 'unit' | 'priority'> &
  Partial<Pick<PurchaseRequest, 'materialId' | 'warehouseId' | 'nodeId'>> & { readonly note?: string };

/** A quote and the quantity given to it. */
export interface AwardLine {
  readonly quoteId: EntityId;
  readonly quantity: number;
}

/** A component of a project that is bought, with the request it already has. */
export interface PurchasableComponent {
  readonly nodeId: EntityId;
  readonly code: string;
  readonly name: string;
  readonly productName: string;
  readonly lotSize: number;
  readonly unit: Unit;
  readonly specificationFiles: number;
  readonly requestId: EntityId | null;
}

export interface PurchaseStageChange {
  readonly done: boolean;
  readonly date?: IsoDate | null;
  readonly startDate?: IsoDate | null;
  readonly note?: string | null;
  /** Completes the stage without its preconditions. */
  readonly skip?: boolean;
}

export abstract class PurchaseRepository extends RemoteRepository<PurchaseRequest, PurchaseDraft> {
  /** One page of list rows, newest number first. */
  abstract search(filter: PurchaseListFilter, page: number, pageSize: number): Promise<PurchaseListPage>;
  /** The request of one component, in full (none or one). */
  abstract forNode(nodeId: EntityId): Promise<PurchaseRequest[]>;
  /** The newest requests of one project's components (at most one page of 200). */
  abstract forProject(projectId: EntityId): Promise<PurchaseRequest[]>;
  /** The newest requests delivered and not yet received into the warehouse (at most one page of 200). */
  abstract awaitingReceipt(): Promise<PurchaseRequest[]>;
  /** Figures over every request. */
  abstract summary(): Promise<PurchaseSummary>;
  abstract setStage(purchase: PurchaseRequest, key: PurchaseStageKey, change: PurchaseStageChange): Promise<PurchaseRequest>;
  abstract setMcdm(purchase: PurchaseRequest, mcdm: McdmMatrix): Promise<PurchaseRequest>;
  abstract setQuality(purchase: PurchaseRequest, result: QualityResult | null, correctiveAction: string): Promise<PurchaseRequest>;
  abstract addQuote(purchase: PurchaseRequest, quote: Omit<SupplierQuote, 'id'>): Promise<PurchaseRequest>;
  abstract updateQuote(purchase: PurchaseRequest, quoteId: EntityId, quote: Omit<SupplierQuote, 'id'>): Promise<PurchaseRequest>;
  abstract removeQuote(purchase: PurchaseRequest, quoteId: EntityId): Promise<PurchaseRequest>;
  /** The whole list of awards; quotes left out lose theirs. */
  abstract setAwards(purchase: PurchaseRequest, awards: readonly AwardLine[]): Promise<PurchaseRequest>;
  abstract setOrder(purchase: PurchaseRequest, awardId: EntityId, date: IsoDate, note: string): Promise<PurchaseRequest>;
  abstract setAwardEta(purchase: PurchaseRequest, awardId: EntityId, eta: IsoDate, revisedEta: IsoDate | null, reason: string): Promise<PurchaseRequest>;
  abstract setArrival(purchase: PurchaseRequest, awardId: EntityId, date: IsoDate | null, note: string): Promise<PurchaseRequest>;
  abstract setAwardQuality(
    purchase: PurchaseRequest,
    awardId: EntityId,
    result: QualityResult | null,
    date: IsoDate | null,
    note: string,
    correctiveAction: string,
  ): Promise<PurchaseRequest>;
  abstract receiveAward(purchase: PurchaseRequest, awardId: EntityId, date: IsoDate | null): Promise<PurchaseRequest>;
  abstract purchasableComponents(projectId: EntityId): Promise<PurchasableComponent[]>;
  abstract addContact(purchase: PurchaseRequest, contact: Omit<SupplierContact, 'id' | 'rfqNumber'>): Promise<PurchaseRequest>;
  abstract updateContact(purchase: PurchaseRequest, contactId: EntityId, contact: Omit<SupplierContact, 'id' | 'rfqNumber'>): Promise<PurchaseRequest>;
  abstract removeContact(purchase: PurchaseRequest, contactId: EntityId): Promise<PurchaseRequest>;
}
export type { LineDraft, StationOperationDraft, WorkstationDraft } from '../models/routing';

export abstract class WorkstationRepository extends RemoteRepository<Workstation, WorkstationDraft> {
  /** How many routing operations are planned on each workstation. */
  abstract operationCounts(): Promise<ReadonlyMap<EntityId, number>>;
  /** Spec 12, L3: a new price from a date (a new row; the older ones stay). */
  abstract addRate(station: Workstation, rate: number, effectiveFrom: IsoDate): Promise<Workstation>;
  /** Spec 12, L3: only a price that has not come into force yet. */
  abstract removeRate(station: Workstation, rateId: EntityId): Promise<Workstation>;
}

export abstract class LineRepository extends RemoteRepository<ProductionLine, LineDraft> {
  /** Part 21: the line's stations by code, each with its operations. */
  abstract stations(lineId: EntityId): Promise<LineStation[]>;
}
/** Part 21: the stations' operations, their own table edited row by row. */
export abstract class StationOperationRepository extends RemoteRepository<StationOperation, StationOperationDraft> {
  /** One place up (-1) or down (+1) in its station's list; the neighbour moves too, so read the list again after. */
  abstract move(operation: StationOperation, step: -1 | 1): Promise<StationOperation>;
  /** S12: copies these operations (of any station) to the end of a station's list; the originals stay. Returns the copies. */
  abstract copy(workstationId: EntityId, operationIds: readonly EntityId[]): Promise<StationOperation[]>;
}

export interface OperationDraft {
  /** The component whose route the operation joins; the server fills the rest with the new-operation defaults. */
  readonly nodeId: EntityId;
}

export abstract class OperationRepository extends RemoteRepository<RoutingOperation, OperationDraft> {
  abstract forNode(nodeId: EntityId): Promise<RoutingOperation[]>;
  /** The component's route with its groups. */
  abstract route(nodeId: EntityId): Promise<{ operations: RoutingOperation[]; groups: OperationGroup[] }>;
  abstract createGroup(nodeId: EntityId, operationIds: readonly EntityId[], unitCost: number): Promise<OperationGroup>;
  abstract updateGroup(group: OperationGroup, unitCost: number): Promise<OperationGroup>;
  abstract deleteGroup(group: OperationGroup): Promise<void>;
  /** Saves only the fields in `changes`, on top of the server's current copy (planning, progress, completion and quality are separate endpoints). */
  abstract updateFields(op: RoutingOperation, changes: Partial<RoutingOperation>): Promise<RoutingOperation>;
  /** Part 21: adds the picked stations' ticked operations at the end of the route, in order; returns the operations added. */
  abstract addFromLine(nodeId: EntityId, lineId: EntityId, picks: readonly LineStationPick[]): Promise<RoutingOperation[]>;
}
export abstract class DepartmentRepository extends RemoteRepository<Department> {}
export type EmployeeDraft = Omit<Employee, 'id' | 'version' | 'mustChangePassword'> & { readonly password: string };

export abstract class EmployeeRepository extends RemoteRepository<Employee, EmployeeDraft> {
  abstract list(filter: EmployeeFilter, page: number, pageSize: number): Promise<EmployeeListPage>;
  abstract setActive(employee: Employee, active: boolean): Promise<Employee>;
  abstract resetPassword(employee: Employee, newPassword: string): Promise<Employee>;
  /** Lifts the sign-in block (too many wrong passwords) so the employee can try again at once. */
  abstract removeLoginBlock(employee: Employee): Promise<void>;
}
export type TaskDraft = Pick<
  WorkTask,
  'kind' | 'projectId' | 'nodeId' | 'operationId' | 'purchaseId' | 'purchaseStage' | 'title' | 'description' | 'createdById' | 'departmentId' | 'assigneeId' | 'start' | 'end' | 'notes' | 'targetQuantity'
>;

export abstract class TaskRepository extends RemoteRepository<WorkTask, TaskDraft> {
  abstract listManaged(): Promise<WorkTask[]>;
  abstract listMine(): Promise<WorkTask[]>;
  /** One page of a tab of the manager's board, each task in full, with the counts. */
  abstract searchManaged(tab: TaskTab, page: number, pageSize: number): Promise<ManagedTaskPage>;
  /** The caller's own tasks that are not completed. */
  abstract mineOpen(): Promise<WorkTask[]>;
  /** One page of the caller's completed tasks, newest first. */
  abstract mineCompleted(page: number, pageSize: number): Promise<TaskPage>;
  abstract departmentReport(): Promise<DepartmentTaskReport[]>;
  abstract nodeCounts(projectId: EntityId): Promise<NodeTaskCount[]>;
  /** One page of the tasks on a component and below it. */
  abstract nodeTasks(nodeId: EntityId, page: number, pageSize: number): Promise<NodeTaskPage>;
  abstract seen(task: WorkTask): Promise<WorkTask>;
  abstract accept(task: WorkTask): Promise<WorkTask>;
  abstract start(task: WorkTask): Promise<WorkTask>;
  abstract complete(task: WorkTask): Promise<WorkTask>;
  abstract logProgress(task: WorkTask, completedQuantity: number, qualityOk: boolean, note: string): Promise<WorkTask>;
  abstract returnTask(task: WorkTask, reason: RejectReason, note: string): Promise<WorkTask>;
  abstract resend(task: WorkTask, departmentId: EntityId, assigneeId: EntityId, note: string): Promise<WorkTask>;
  abstract setArchived(task: WorkTask, archived: boolean): Promise<WorkTask>;
  abstract messages(taskId: EntityId): Promise<TaskMessage[]>;
  abstract postMessage(taskId: EntityId, text: string): Promise<TaskMessage>;
  abstract markRead(taskId: EntityId): Promise<void>;
}
export interface RoleDraft {
  readonly name: string;
  readonly description: string;
  readonly color: string;
  /** Permissions are copied from this role when given, otherwise the role starts with dashboard.view only. */
  readonly copyFromRoleId?: EntityId;
}

export abstract class RoleRepository extends RemoteRepository<Role, RoleDraft> {
  /** How many users hold each role, counted by the server. */
  abstract employeeCounts(): Promise<ReadonlyMap<EntityId, number>>;
  abstract setPermissions(role: Role, permissions: readonly string[]): Promise<Role>;
}
export type CustomFieldDraft = Omit<CustomFieldDefinition, 'id' | 'order' | 'version'>;

export abstract class CustomFieldRepository extends RemoteRepository<CustomFieldDefinition, CustomFieldDraft> {
  /** The entity's definitions in their new order (every one exactly once). */
  abstract reorder(entity: CustomFieldEntity, ids: readonly EntityId[]): Promise<void>;
}

export interface CustomValuesSaved {
  readonly values: Readonly<Record<string, CustomFieldValue>>;
  /** Labels of the active required fields still without a value. */
  readonly missing: readonly string[];
  /** The record's new version. */
  readonly version: number;
}

/** Saves the dynamic-field values a record carries. */
export abstract class CustomValuesGateway {
  abstract save(entity: CustomFieldEntity, id: EntityId, version: number, values: Readonly<Record<string, CustomFieldValue>>): Promise<CustomValuesSaved>;
}
export abstract class ProgramRepository extends RemoteRepository<Program, Pick<Program, 'code' | 'name' | 'description'>> {}
export interface ProjectModelDraft {
  readonly projectId: EntityId;
  /** Left empty, the server suggests the next code (project code + running number). */
  readonly code: string;
  readonly name: string;
  readonly description: string;
}

export abstract class ProjectModelRepository extends RemoteRepository<ProjectModel, ProjectModelDraft> {
  abstract forProject(projectId: EntityId): Promise<ProjectModel[]>;
  abstract addUnits(model: ProjectModel, count: number): Promise<ProjectModel>;
  abstract updateUnit(model: ProjectModel, unitId: EntityId, status: SerialUnitStatus, note: string): Promise<ProjectModel>;
  abstract removeUnit(model: ProjectModel, unitId: EntityId): Promise<ProjectModel>;
}

/** The company at the root of the hierarchy (one record). */
export abstract class CompanyRepository {
  abstract get(): Promise<CompanyProfile & { readonly version: number }>;
  abstract save(profile: CompanyProfile, version: number): Promise<CompanyProfile & { readonly version: number }>;
}
export type WarehouseDraft = Omit<Warehouse, 'id' | 'shelves' | 'createdAt' | 'version'>;

export abstract class WarehouseRepository extends RemoteRepository<Warehouse, WarehouseDraft> {
  /** One page of what the warehouse holds, one row per card and place. */
  abstract stock(id: EntityId, filter: WarehouseStockFilter, page: number, pageSize: number): Promise<WarehouseStockPage>;
  abstract shelfUsage(id: EntityId): Promise<ShelfUsage[]>;
  abstract addShelf(warehouse: Warehouse, shelf: Omit<Shelf, 'id'>): Promise<Warehouse>;
  abstract addShelfRange(warehouse: Warehouse, prefix: string, count: number): Promise<Warehouse>;
  abstract updateShelf(warehouse: Warehouse, shelfId: EntityId, changes: Omit<Shelf, 'id'>): Promise<Warehouse>;
  abstract removeShelf(warehouse: Warehouse, shelfId: EntityId): Promise<Warehouse>;
}
export type CatalogOptionDraft = Pick<CatalogOption, 'list' | 'name' | 'code'>;

export abstract class CatalogOptionRepository extends RemoteRepository<CatalogOption, CatalogOptionDraft> {}
export type RequisitionDraft = Omit<Requisition, 'id' | 'version' | 'number' | 'status' | 'deliveredAt' | 'lines'> & {
  /** Paper requisitions bring their own number; system ones are numbered by the server. */
  readonly number?: string;
  readonly lines: readonly Omit<RequisitionLine, 'id'>[];
};

export interface RequisitionIssueLine {
  readonly lineId: EntityId;
  readonly materialId: EntityId;
  readonly warehouseId: EntityId | null;
  readonly shelfId: EntityId | null;
  readonly quantity: number;
  readonly sellPrice: number | null;
}

export interface RequisitionCounts {
  readonly open: number;
  readonly new: number;
  readonly preparing: number;
  readonly ready: number;
  readonly overdue: number;
}

export abstract class RequisitionRepository extends RemoteRepository<Requisition, RequisitionDraft> {
  /** How many requisitions are in each state, over all of them. */
  abstract counts(): Promise<RequisitionCounts>;
  /** One page of the requisition board. */
  abstract search(filter: RequisitionFilter, page: number, pageSize: number): Promise<RequisitionPage>;
  abstract setStatus(requisition: Requisition, status: RequisitionStatus): Promise<Requisition>;
  abstract issue(requisition: Requisition, date: IsoDate, lines: readonly RequisitionIssueLine[]): Promise<Requisition>;
}
