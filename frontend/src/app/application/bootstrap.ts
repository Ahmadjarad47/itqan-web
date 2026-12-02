import { inject, Injectable } from '@angular/core';
import { DataCoverage } from '@core/data/data-coverage';
import { ToastService } from '@core/feedback/toast.service';
import { Permission } from '@domain/models';
import { AuthorizationService } from './auth/authorization.service';
import { BomStore } from './state/bom.store';
import { CustomFieldStore } from './state/custom-field.store';
import { InventoryStore } from './state/inventory.store';
import { DepartmentStore, EmployeeStore } from './state/organization.store';
import { ProgramStore, ProjectModelStore } from './state/program.store';
import { ProjectStore } from './state/project.store';
import { PurchaseStore } from './state/purchase.store';
import { RoleStore } from './state/role.store';
import { LineStore, RoutingStore, WorkstationStore } from './state/routing.store';
import { SessionStore } from './state/session.store';
import { LiveUpdates } from './state/live-updates';
import { SupplierStore } from './state/supplier.store';
import { TaskStore } from './state/task.store';
import { CatalogOptionStore, RequisitionStore, WarehouseStore } from './state/warehouse.store';

interface Loadable {
  load(): Promise<void>;
  reset(): void;
}

/** A store and the permissions that let the server answer for it (any one of them). No permission means any signed-in employee. */
type Source = readonly [store: Loadable, needs?: readonly Permission[]];

/** A list a screen reads whole. */
export type DataKey =
  | 'departments'
  | 'employees'
  | 'roles'
  | 'projects'
  | 'programs'
  | 'materials'
  | 'suppliers'
  | 'workstations'
  | 'lines'
  | 'customFields'
  | 'warehouses'
  | 'catalog'
  | 'requisitions';

/**
 * Loads data when a screen first needs it, and never at start-up: each route names the lists it reads (`needs`), and each is
 * read once and then kept in step by the live updates. Product trees, models and routes are read per project or component by
 * the screens that open them; purchases and tasks are paged by the server. A list the employee may not read is left empty
 * instead of asking the server for a refusal.
 */
@Injectable({ providedIn: 'root' })
export class ApplicationState {
  private readonly auth = inject(AuthorizationService);
  private readonly toast = inject(ToastService);
  private readonly coverage = inject(DataCoverage);

  private readonly lists: Readonly<Record<DataKey, Source>> = {
    departments: [inject(DepartmentStore)],
    employees: [inject(EmployeeStore)],
    roles: [inject(RoleStore)],
    projects: [inject(ProjectStore), ['projects.view']],
    programs: [inject(ProgramStore), ['projects.view']],
    materials: [inject(InventoryStore), ['inventory.view']],
    suppliers: [inject(SupplierStore), ['procurement.view', 'inventory.view']],
    workstations: [inject(WorkstationStore), ['production.view']],
    lines: [inject(LineStore), ['production.view']],
    customFields: [inject(CustomFieldStore)],
    warehouses: [inject(WarehouseStore), ['inventory.view']],
    catalog: [inject(CatalogOptionStore), ['inventory.view']],
    requisitions: [inject(RequisitionStore), ['inventory.view']],
  };

  /** Read a project, component or page at a time. Loading one again re-reads only what its screens brought in. */
  private readonly onDemand = [inject(BomStore), inject(ProjectModelStore), inject(RoutingStore)] as const;
  private readonly paged = [inject(PurchaseStore), inject(TaskStore)] as const;

  private readonly requested = new Map<DataKey, Promise<void>>();

  /** Resolves when the lists are loaded (or could not be: the screen opens anyway and the employee is told). */
  async ensure(keys: readonly DataKey[]): Promise<void> {
    const results = await Promise.allSettled(keys.filter((key) => this.mayRead(key)).map((key) => this.read(key)));
    this.report(results);
  }

  /** The live channel was down: whatever was loaded may be stale. */
  async reload(): Promise<void> {
    const loaded = [...this.requested.keys()].map((key) => this.lists[key][0]);
    this.report(await Promise.allSettled([...loaded, ...this.onDemand].map((store) => store.load())));
  }

  /** Another employee is signing in: nothing the previous one loaded stays. */
  reset(): void {
    this.requested.clear();
    this.coverage.clear();
    for (const [store] of Object.values(this.lists)) store.reset();
    for (const store of [...this.onDemand, ...this.paged]) store.reset();
  }

  private mayRead(key: DataKey): boolean {
    const needs = this.lists[key][1];
    return !needs || this.auth.canAny(needs);
  }

  private read(key: DataKey): Promise<void> {
    let request = this.requested.get(key);
    if (!request) {
      request = this.lists[key][0].load().catch((error: unknown) => {
        this.requested.delete(key); // asked again by the next screen
        throw error;
      });
      this.requested.set(key, request);
    }
    return request;
  }

  private report(results: readonly PromiseSettledResult<unknown>[]): void {
    const failed = results.filter((r) => r.status === 'rejected');
    if (failed.length) {
      console.error('Loading failed', failed);
      this.toast.error('تعذّر تحميل بعض البيانات', 'تحقّق من الاتصال ثم أعد تحميل الصفحة.');
    }
  }
}

/** App initializer: resume the session from the renewal cookie. The screens load their own data. */
export async function initializeApplication(): Promise<void> {
  const session = inject(SessionStore);
  inject(LiveUpdates);
  await session.restore();
}
