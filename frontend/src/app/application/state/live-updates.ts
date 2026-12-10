import { effect, inject, Injectable, untracked } from '@angular/core';
import { LiveGateway, LiveMessage } from '@domain/ports/live.gateway';
import { ApplicationState } from '../bootstrap';
import { AttachmentStore } from './attachment.store';
import { BomStore } from './bom.store';
import { CustomFieldStore } from './custom-field.store';
import { InventoryStore } from './inventory.store';
import { DepartmentStore, EmployeeStore } from './organization.store';
import { ProgramStore, ProjectModelStore } from './program.store';
import { ProjectStore } from './project.store';
import { PurchaseStore } from './purchase.store';
import { ReportsRevision } from './reports-revision';
import { RoleStore } from './role.store';
import { RoutingStore, WorkstationStore } from './routing.store';
import { SessionStore } from './session.store';
import { SupplierStore } from './supplier.store';
import { TaskStore } from './task.store';
import { CatalogOptionStore, RequisitionStore, WarehouseStore } from './warehouse.store';

/**
 * Keeps the open screens in step with other people's changes: the server sends a small signal after each save
 * and the record it names is read again (or dropped when it was deleted).
 */
@Injectable({ providedIn: 'root' })
export class LiveUpdates {
  private readonly gateway = inject(LiveGateway);
  private readonly session = inject(SessionStore);
  private readonly state = inject(ApplicationState);
  private readonly files = inject(AttachmentStore);
  private readonly tasks = inject(TaskStore);
  private readonly inventory = inject(InventoryStore);
  private readonly customFields = inject(CustomFieldStore);
  private readonly reports = inject(ReportsRevision);

  private readonly projects = inject(ProjectStore);
  private readonly programs = inject(ProgramStore);
  private readonly models = inject(ProjectModelStore);
  private readonly catalog = inject(CatalogOptionStore);
  private readonly bom = inject(BomStore);
  private readonly routing = inject(RoutingStore);
  private readonly workstations = inject(WorkstationStore);
  private readonly warehouses = inject(WarehouseStore);
  private readonly requisitions = inject(RequisitionStore);
  private readonly suppliers = inject(SupplierStore);
  private readonly purchases = inject(PurchaseStore);
  private readonly employees = inject(EmployeeStore);
  private readonly departments = inject(DepartmentStore);
  private readonly roles = inject(RoleStore);

  private started = false;
  private changeTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => {
      const ready = this.session.isSignedIn() && !this.session.mustChangePassword();
      untracked(() => (ready ? void this.start() : void this.stop()));
    });
  }

  private async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    await this.gateway.connect(
      (message) => this.apply(message),
      () => {
        void this.state.reload();
        this.reports.bump();
      },
    );
  }

  private async stop(): Promise<void> {
    if (!this.started) return;
    this.started = false;
    await this.gateway.disconnect();
  }

  private inventoryChangedSoon(): void {
    clearTimeout(this.changeTimer);
    this.changeTimer = setTimeout(() => this.inventory.changed(), 2000);
  }

  private apply(m: LiveMessage): void {
    switch (m.entity) {
      case 'project':
        void this.projects.syncOne(m.id, m.action);
        this.reports.bump();
        break;
      case 'program':
        void this.programs.syncOne(m.id, m.action);
        this.reports.bump();
        break;
      case 'bom-node':
        void this.bom.syncOne(m.id, m.action);
        this.reports.bump();
        break;
      case 'operation':
        void this.routing.syncOne(m.id, m.action);
        this.reports.bump();
        break;
      case 'project-model':
        void this.models.syncOne(m.id, m.action);
        this.reports.bump();
        break;
      case 'catalog-option':
        void this.catalog.syncOne(m.id, m.action);
        break;
      case 'workstation':
        void this.workstations.syncOne(m.id, m.action);
        this.reports.bump();
        break;
      case 'material':
        void this.inventory.syncOne(m.id, m.action);
        this.inventory.changed();
        break;
      case 'stock-movement':
        // Movements arrive in bursts (a transfer or a requisition issue posts several): the open screens read their
        // page, totals and reports again once.
        this.inventoryChangedSoon();
        break;
      case 'warehouse':
        void this.warehouses.syncOne(m.id, m.action);
        this.inventory.changed();
        break;
      case 'requisition':
        void this.requisitions.syncOne(m.id, m.action);
        this.inventory.changed();
        break;
      case 'supplier':
        void this.suppliers.syncOne(m.id, m.action);
        break;
      case 'purchase':
        void this.purchases.syncOne(m.id, m.action);
        this.inventoryChangedSoon();
        break;
      case 'task':
        void this.tasks.syncOne(m.id, m.action);
        this.reports.bump();
        break;
      case 'task-message':
        this.tasks.messagesChanged();
        break;
      case 'folder':
        this.files.foldersChanged();
        break;
      case 'attachment':
        this.files.changed();
        break;
      case 'field-definition':
        void this.customFields.load().catch(() => undefined);
        break;
      case 'employee':
        void this.employees.syncOne(m.id, m.action);
        if (m.id === this.session.userId()) void this.session.reloadUser();
        break;
      case 'department':
        void this.departments.syncOne(m.id, m.action);
        break;
      case 'role':
        void this.roles.syncOne(m.id, m.action);
        void this.session.reloadUser();
        break;
    }
  }
}
