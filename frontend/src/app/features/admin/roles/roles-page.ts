import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DepartmentStore, EmployeeStore } from '@application/state/organization.store';
import { PagedQuery } from '@application/state/paged-query';
import { RoleStore } from '@application/state/role.store';
import { ConfirmService } from '@core/feedback/confirm.service';
import { ToastService } from '@core/feedback/toast.service';
import { ALL_PERMISSIONS, Employee, EntityId, Permission, PERMISSION_GROUPS, PermissionGroup, Role, ROLE_COLORS } from '@domain/models';
import { EmployeeFilter } from '@domain/ports/employee-list';
import { Avatar } from '@shared/ui/avatar/avatar';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { Pager } from '@shared/ui/pager/pager';
import { FormDraft } from '@shared/ui/form-draft/form-draft';

@Component({
  selector: 'app-roles-page',
  imports: [ReactiveFormsModule, FormDraft, PageHeader, Icon, Modal, Avatar, EmptyState, Pager, RouterLink, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './roles-page.html',
  styleUrl: './roles-page.scss',
})
export class RolesPage {
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly roles = inject(RoleStore);
  private readonly employees = inject(EmployeeStore);
  protected readonly departments = inject(DepartmentStore);

  protected readonly groups = PERMISSION_GROUPS;
  protected readonly colors = ROLE_COLORS;
  protected readonly total = ALL_PERMISSIONS.length;

  protected readonly view = signal<'editor' | 'matrix'>('editor');
  /** The role being edited: kept when the list changes under it (another person's change), first role otherwise. */
  protected readonly selectedId = linkedSignal<readonly Role[], EntityId>({
    source: () => this.roles.sorted(),
    computation: (list, previous) => (previous && list.some((r) => r.id === previous.value) ? previous.value : (list[0]?.id ?? '')),
  });
  protected readonly selected = computed(() => this.roles.find(this.selectedId()));
  protected readonly locked = computed(() => this.selected()?.isAdministrator ?? false);

  // The list of roles: searched, filtered and paged here (it is read whole and stays short).
  protected readonly roleSearch = signal('');
  protected readonly roleKind = signal<'' | 'system' | 'custom'>('');
  protected readonly rolePageSize = 8;
  protected readonly matchingRoles = computed(() => {
    const term = this.roleSearch().trim().toLowerCase();
    const kind = this.roleKind();
    return this.roles
      .sorted()
      .filter((r) => !kind || r.system === (kind === 'system'))
      .filter((r) => !term || `${r.name} ${r.description}`.toLowerCase().includes(term));
  });
  /** Back to the first page when the search or the kind changes. */
  private readonly wantedRolePage = linkedSignal({ source: () => `${this.roleKind()}|${this.roleSearch()}`, computation: () => 1 });
  protected readonly rolePage = computed(() => Math.min(this.wantedRolePage(), Math.max(1, Math.ceil(this.matchingRoles().length / this.rolePageSize))));
  protected readonly rolesShown = computed(() => this.matchingRoles().slice((this.rolePage() - 1) * this.rolePageSize, this.rolePage() * this.rolePageSize));

  // The permissions: searched and filtered by module and by whether the selected role holds them.
  protected readonly permissionSearch = signal('');
  protected readonly moduleFilter = signal('');
  protected readonly grantFilter = signal<'' | 'granted' | 'denied'>('');
  /** Every group with the permissions that match; a group's switch still acts on all of its permissions. */
  protected readonly visibleGroups = computed(() => {
    const term = this.permissionSearch().trim().toLowerCase();
    const module = this.moduleFilter();
    // "Granted" is about the selected role, so it filters the editor only.
    const grant = this.view() === 'editor' ? this.grantFilter() : '';
    const role = this.selected();
    return this.groups
      .filter((group) => !module || group.module === module)
      .map((group) => ({
        group,
        permissions: group.permissions.filter(
          (p) =>
            (!term || `${p.label} ${p.hint} ${p.key}`.toLowerCase().includes(term)) &&
            (!grant || !role || role.permissions.includes(p.key) === (grant === 'granted')),
        ),
      }))
      .filter((entry) => entry.permissions.length);
  });

  /** One page of the users holding the selected role, as the server searches them. */
  protected readonly members = new PagedQuery<EmployeeFilter, Employee>({ q: '', roleId: '', departmentId: '', status: '' }, 10, async (filter, page, size) =>
    filter.roleId ? this.employees.search(filter, page, size) : { items: [], page, pageSize: size, total: 0 },
  );

  /** Users per role, counted by the server. */
  protected readonly roleCounts = signal<ReadonlyMap<EntityId, number> | undefined>(undefined);

  private readonly roleTotal = computed(() => this.roles.all().length);

  constructor() {
    // Another role: its members, from the first page, without the previous role's filters.
    effect(() => {
      const roleId = this.selectedId();
      untracked(() => this.members.patch({ q: '', roleId, departmentId: '', status: '' }));
    });
    let first = true;
    effect((onCleanup) => {
      this.employees.revision();
      this.roleTotal();
      const timer = setTimeout(() => untracked(() => this.refresh(!first)), first ? 0 : 1000);
      onCleanup(() => clearTimeout(timer));
      first = false;
    });
    inject(DestroyRef).onDestroy(() => this.members.destroy());
  }

  private refresh(membersToo: boolean): void {
    if (membersToo) void this.members.reload();
    void this.roles.employeeCounts().then(
      (counts) => this.roleCounts.set(counts),
      () => undefined, // the counts show a dash
    );
  }

  protected departmentName(id: EntityId): string {
    return this.departments.find(id)?.name ?? '';
  }
  protected readonly creating = signal(false);
  /** What the editor shows under the role's details. */
  protected readonly section = signal<'permissions' | 'members'>('permissions');

  protected readonly form = this.fb.group({
    name: ['', Validators.required],
    description: [''],
    color: [ROLE_COLORS[1] as string],
    copyFrom: [''],
  });

  protected has(role: Role, permission: Permission): boolean {
    return role.permissions.includes(permission);
  }

  protected groupState(role: Role, group: PermissionGroup): 'all' | 'some' | 'none' {
    const count = group.permissions.filter((p) => role.permissions.includes(p.key)).length;
    return count === group.permissions.length ? 'all' : count ? 'some' : 'none';
  }

  protected toggle(role: Role, permission: Permission): void {
    if (role.isAdministrator) return;
    this.roles.togglePermission(role.id, permission);
  }

  protected toggleGroup(role: Role, group: PermissionGroup): void {
    if (role.isAdministrator) return;
    const keys = group.permissions.map((p) => p.key);
    const next =
      this.groupState(role, group) === 'all'
        ? role.permissions.filter((p) => !keys.includes(p))
        : [...new Set([...role.permissions, ...keys])];
    this.roles.setPermissions(role.id, next);
  }

  protected rename(field: 'name' | 'description', value: string): void {
    if (field === 'name' && !value.trim()) return;
    this.roles.update(this.selectedId(), { [field]: value.trim() });
  }

  protected setColor(color: string): void {
    this.roles.update(this.selectedId(), { color });
  }

  protected openCreate(): void {
    this.form.reset({ color: ROLE_COLORS[1], copyFrom: '' });
    this.creating.set(true);
  }

  protected async create(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { name, description, color, copyFrom } = this.form.getRawValue();
    const role = await this.roles.create({ name, description, color, copyFromRoleId: copyFrom || undefined }).catch(() => null);
    if (!role) return;
    this.selectedId.set(role.id);
    this.creating.set(false);
    this.toast.success('تم إنشاء الدور', role.name);
  }

  protected async remove(role: Role): Promise<void> {
    // The server also refuses to delete a role that users still hold.
    const assigned = this.roleCounts()?.get(role.id) ?? 0;
    if (assigned) {
      this.toast.warning('لا يمكن حذف الدور', `يوجد ${assigned} مستخدم مرتبط به — انقلهم إلى دور آخر أولاً`);
      return;
    }
    const accepted = await this.confirm.ask({ title: 'حذف الدور', message: `حذف الدور «${role.name}» نهائياً؟`, confirmLabel: 'حذف', danger: true });
    if (accepted && (await this.roles.remove(role.id))) this.toast.info('تم حذف الدور');
  }
}
