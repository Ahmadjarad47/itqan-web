import { inject, Injectable } from '@angular/core';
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
import { SupplierStore } from './state/supplier.store';
import { TaskStore } from './state/task.store';
import { CatalogOptionStore, RequisitionStore, WarehouseStore } from './state/warehouse.store';

/** Hydrates every store. Runs once the employee is signed in (at start-up when a session resumes, or right after sign-in). */
@Injectable({ providedIn: 'root' })
export class ApplicationState {
  private readonly stores = [
    inject(ProjectStore),
    inject(BomStore),
    inject(InventoryStore),
    inject(SupplierStore),
    inject(PurchaseStore),
    inject(WorkstationStore),
    inject(RoutingStore),
    inject(DepartmentStore),
    inject(EmployeeStore),
    inject(TaskStore),
    inject(RoleStore),
    inject(CustomFieldStore),
    inject(ProgramStore),
    inject(ProjectModelStore),
    inject(WarehouseStore),
    inject(CatalogOptionStore),
    inject(RequisitionStore),
  ];

  async load(): Promise<void> {
    await Promise.all(this.stores.map((store) => store.load()));
  }
}

/** App initializer: resume the session from the renewal cookie, then load the data when there is one. */
export async function initializeApplication(): Promise<void> {
  const session = inject(SessionStore);
  const state = inject(ApplicationState);
  await session.restore();
  if (session.isSignedIn() && !session.mustChangePassword()) {
    await state.load();
  }
}
