import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { EmployeeStore } from '@application/state/organization.store';
import { PagedQuery } from '@application/state/paged-query';
import { AuditEntry, AuditFilter } from '@domain/models';
import { AuditLogGateway } from '@domain/ports/audit-log.gateway';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { Pager } from '@shared/ui/pager/pager';
import { ACTION_LABELS, AUDIT_ENTITY_GROUPS, auditRows, changedFields, entityLabel, fieldLabel, recordName } from './audit-labels';

export const AUDIT_PAGE_SIZE = 25;

const EMPTY_FILTER: AuditFilter = { entity: '', action: '', userId: '', entityId: '', from: '', to: '' };
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const timeFormat = new Intl.DateTimeFormat('ar-SY-u-nu-latn', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** Every insert, update and delete in the system, newest first: who made it, when, and what changed. */
@Component({
  selector: 'app-audit-log-page',
  imports: [PageHeader, Icon, Modal, EmptyState, Pager],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './audit-log-page.html',
  styleUrl: './audit-log-page.scss',
})
export class AuditLogPage {
  private readonly gateway = inject(AuditLogGateway);
  protected readonly employees = inject(EmployeeStore);

  protected readonly groups = AUDIT_ENTITY_GROUPS;
  protected readonly actions = Object.entries(ACTION_LABELS) as [keyof typeof ACTION_LABELS, string][];
  protected readonly actionLabel = ACTION_LABELS;
  protected readonly badge = { insert: 'badge--success', update: 'badge--warning', delete: 'badge--danger' } as const;
  protected readonly entityLabel = entityLabel;

  protected readonly list = new PagedQuery<AuditFilter, AuditEntry>(EMPTY_FILTER, AUDIT_PAGE_SIZE, (filter, page, size) =>
    this.gateway.search(filter, page, size),
  );

  protected readonly users = computed(() => [...this.employees.all()].sort((a, b) => a.name.localeCompare(b.name, 'ar')));
  protected readonly filtered = computed(() => Object.values(this.list.filter()).some((value) => value !== ''));

  protected readonly rows = computed(() =>
    this.list.items().map((entry) => ({
      entry,
      time: timeFormat.format(new Date(entry.at)),
      kind: entityLabel(entry.entity),
      name: recordName(entry),
      changes: changedFields(entry).map(fieldLabel).join('، '),
    })),
  );

  /** The record id typed in the box; only a full id is sent. */
  protected readonly idText = signal('');
  protected readonly idInvalid = computed(() => !!this.idText().trim() && !GUID.test(this.idText().trim()));

  protected readonly opened = signal<AuditEntry | null>(null);
  protected readonly detailOpen = signal(false);
  protected readonly detail = computed(() => {
    const entry = this.opened();
    return entry && { entry, time: timeFormat.format(new Date(entry.at)), kind: entityLabel(entry.entity), name: recordName(entry), rows: auditRows(entry) };
  });

  constructor() {
    void this.list.reload();
    inject(DestroyRef).onDestroy(() => this.list.destroy());
  }

  protected patch(change: Partial<AuditFilter>): void {
    this.list.patch(change);
  }

  protected typeId(text: string): void {
    this.idText.set(text);
    const id = text.trim();
    if (!id || GUID.test(id)) this.list.patch({ entityId: id.toLowerCase() }, { debounce: true });
  }

  /** Shows only this record's history. */
  protected historyOf(entry: AuditEntry): void {
    this.detailOpen.set(false);
    this.idText.set(entry.entityId);
    this.list.patch({ entityId: entry.entityId, entity: entry.entity, action: '' });
  }

  protected open(entry: AuditEntry): void {
    this.opened.set(entry);
    this.detailOpen.set(true);
  }

  protected clearFilters(): void {
    this.idText.set('');
    this.list.patch(EMPTY_FILTER);
  }
}
