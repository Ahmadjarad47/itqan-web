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
import { RoutingStore, WorkstationStore } from './state/routing.store';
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

/**
 * Hydrates the stores. Runs once the employee is signed in (at start-up when a session resumes, or right after sign-in).
 * A store the employee may not read is left empty instead of asking the server for a refusal.
 */
@Injectable({ providedIn: 'root' })
export class ApplicationState {
  private readonly auth = inject(AuthorizationService);
  private readonly toast = inject(ToastService);
  private readonly coverage = inject(DataCoverage);

  private readonly sources: readonly Source[] = [
    [inject(DepartmentStore)],
    [inject(EmployeeStore)],
    [inject(RoleStore)],
    [inject(ProjectStore), ['projects.view']],
    [inject(ProgramStore), ['projects.view']],
    [inject(ProjectModelStore), ['projects.view']],
    [inject(BomStore), ['projects.view']],
    [inject(InventoryStore), ['inventory.view']],
    [inject(SupplierStore), ['procurement.view', 'inventory.view']],
    [inject(PurchaseStore), ['procurement.view', 'inventory.view']],
    [inject(WorkstationStore), ['production.view']],
    [inject(RoutingStore), ['production.view']],
    [inject(TaskStore), ['tasks.manage', 'tasks.own']],
    [inject(CustomFieldStore)],
    [inject(WarehouseStore), ['inventory.view']],
    [inject(CatalogOptionStore), ['inventory.view']],
    [inject(RequisitionStore), ['inventory.view']],
  ];

  async load(): Promise<void> {
    const wanted = this.sources.filter(([, needs]) => !needs || this.auth.canAny(needs));
    // A store this employee may not read must not keep what a previous employee in this tab loaded.
    for (const source of this.sources) if (!wanted.includes(source)) source[0].reset();
    this.coverage.clear();
    const results = await Promise.allSettled(wanted.map(([store]) => store.load()));
    const failed = results.filter((r) => r.status === 'rejected');
    if (failed.length) {
      console.error('Loading failed', failed);
      this.toast.error('تعذّر تحميل بعض البيانات', 'تحقّق من الاتصال ثم أعد تحميل الصفحة.');
    }
  }
}

/** App initializer: resume the session from the renewal cookie, then load the data when there is one. */
export async function initializeApplication(): Promise<void> {
  const session = inject(SessionStore);
  const state = inject(ApplicationState);
  inject(LiveUpdates);
  await session.restore();
  if (session.isSignedIn() && !session.mustChangePassword()) {
    await state.load();
  }
}
