import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DepartmentStore, EmployeeStore } from '@application/state/organization.store';
import { PagedQuery } from '@application/state/paged-query';
import { RoleStore } from '@application/state/role.store';
import { SessionStore } from '@application/state/session.store';
import { ToastService } from '@core/feedback/toast.service';
import { Employee, EntityId } from '@domain/models';
import { EmployeeFilter } from '@domain/ports/employee-list';
import { Avatar } from '@shared/ui/avatar/avatar';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { Pager } from '@shared/ui/pager/pager';
import { FormDraft } from '@shared/ui/form-draft/form-draft';
import { BackupsCard } from './backups/backups-card';

@Component({
  selector: 'app-users-page',
  imports: [ReactiveFormsModule, FormDraft, BackupsCard, PageHeader, Icon, Modal, Avatar, EmptyState, Pager],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './users-page.html',
  styleUrl: './users-page.scss',
})
export class UsersPage {
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly session = inject(SessionStore);
  protected readonly employees = inject(EmployeeStore);
  protected readonly roles = inject(RoleStore);
  protected readonly departments = inject(DepartmentStore);

  protected readonly dialogOpen = signal(false);
  protected readonly editingId = signal<EntityId | null>(null);

  /** One page of users by name, as the server searches them. */
  protected readonly list = new PagedQuery<EmployeeFilter, Employee>({ q: '', roleId: '', departmentId: '', status: '' }, 20, (filter, page, size) =>
    this.employees.search(filter, page, size),
  );

  protected readonly rows = computed(() =>
    this.list.items().map((listed) => {
      // The held copy carries an edit made here before the page is read again.
      const user = this.employees.find(listed.id) ?? listed;
      return { user, role: this.roles.find(user.roleId), department: this.departments.find(user.departmentId) };
    }),
  );

  protected readonly filtered = computed(() => Object.values(this.list.filter()).some((value) => value !== ''));

  /** Users per role, counted by the server. */
  protected readonly roleCounts = signal<ReadonlyMap<EntityId, number> | undefined>(undefined);
  protected readonly totalUsers = computed(() => {
    const counts = this.roleCounts();
    return counts && [...counts.values()].reduce((sum, count) => sum + count, 0);
  });

  constructor() {
    let first = true;
    effect((onCleanup) => {
      this.employees.revision();
      const timer = setTimeout(() => untracked(() => this.refresh()), first ? 0 : 1000);
      first = false;
      onCleanup(() => clearTimeout(timer));
    });
    inject(DestroyRef).onDestroy(() => this.list.destroy());
  }

  private refresh(): void {
    void this.list.reload();
    void this.roles.employeeCounts().then(
      (counts) => this.roleCounts.set(counts),
      () => undefined, // the chips show a dash
    );
  }

  protected clearFilters(): void {
    this.list.patch({ q: '', roleId: '', departmentId: '', status: '' });
  }

  protected readonly form = this.fb.group({
    name: ['', Validators.required],
    title: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    departmentId: ['', Validators.required],
    roleId: ['', Validators.required],
    active: [true],
    password: [''],
  });

  protected readonly resetting = signal<Employee | null>(null);
  protected readonly resetOpen = signal(false);
  protected readonly newPassword = signal('');

  private isAdminRole(roleId: EntityId): boolean {
    return this.roles.find(roleId)?.isAdministrator ?? false;
  }

  protected isSelf(user: Employee): boolean {
    return user.id === this.session.userId();
  }

  /** Prevents locking the system out of its last active administrator. */
  private isLastAdmin(user: Employee): boolean {
    return this.isAdminRole(user.roleId) && this.employees.activeUsers().filter((e) => this.isAdminRole(e.roleId)).length <= 1;
  }

  protected changeRole(user: Employee, select: HTMLSelectElement): void {
    const roleId = select.value;
    if (this.isLastAdmin(user) && !this.isAdminRole(roleId)) {
      this.toast.warning('لا يمكن تغيير الدور', 'يجب أن يبقى مدير نظام واحد نشط على الأقل');
      select.value = user.roleId;
      return;
    }
    this.employees.update(user.id, { roleId });
    this.toast.success('تم تحديث الدور', `${user.name} ← ${this.roles.find(roleId)?.name}`);
  }

  protected toggleActive(user: Employee): void {
    if (user.active && (this.isSelf(user) || this.isLastAdmin(user))) {
      this.toast.warning('لا يمكن تعطيل هذا المستخدم', this.isSelf(user) ? 'لا يمكنك تعطيل حسابك الحالي' : 'آخر مدير نظام نشط');
      return;
    }
    this.employees.update(user.id, { active: !user.active });
  }

  protected openCreate(): void {
    this.editingId.set(null);
    this.form.reset({
      active: true,
      roleId: this.roles.sorted().find((r) => !r.isAdministrator && r.permissions.includes('tasks.own'))?.id ?? '',
      departmentId: '',
      password: '',
    });
    this.form.controls.password.setValidators([Validators.required, Validators.minLength(8)]);
    this.form.controls.password.updateValueAndValidity();
    this.dialogOpen.set(true);
  }

  protected openEdit(user: Employee): void {
    this.editingId.set(user.id);
    this.form.setValue({ name: user.name, title: user.title, email: user.email, departmentId: user.departmentId, roleId: user.roleId, active: user.active, password: '' });
    this.form.controls.password.clearValidators();
    this.form.controls.password.updateValueAndValidity();
    this.dialogOpen.set(true);
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue();
    const id = this.editingId();
    if (id) {
      const current = this.employees.find(id)!;
      if (this.isLastAdmin(current) && (!this.isAdminRole(value.roleId) || !value.active)) {
        this.toast.warning('لا يمكن الحفظ', 'يجب أن يبقى مدير نظام واحد نشط على الأقل');
        return;
      }
      const { password: _password, ...changes } = value;
      this.employees.update(id, changes);
      this.toast.success('تم تحديث المستخدم');
    } else {
      const created = await this.employees.create({ ...value, active: true }).catch((error: Error) => {
        this.toast.error('تعذّرت إضافة المستخدم', error.message);
        return null;
      });
      if (!created) return;
      if (!value.active) this.employees.update(created.id, { active: false });
      this.toast.success('تمت إضافة المستخدم', value.name);
    }
    this.dialogOpen.set(false);
  }
  protected async unblock(user: Employee): Promise<void> {
    if (await this.employees.removeLoginBlock(user.id)) {
      this.toast.success('تم رفع حظر الدخول', user.name);
    }
  }

  protected openReset(user: Employee): void {
    this.resetting.set(user);
    this.newPassword.set('');
    this.resetOpen.set(true);
  }

  protected async confirmReset(): Promise<void> {
    const user = this.resetting();
    if (!user) return;
    if (this.newPassword().length < 8) {
      this.toast.warning('كلمة السر قصيرة', '8 أحرف على الأقل، فيها حرف ورقم');
      return;
    }
    if (await this.employees.resetPassword(user.id, this.newPassword())) {
      this.toast.success('تم تعيين كلمة سر جديدة', 'سيُطلب من الموظف تغييرها عند الدخول');
      this.resetOpen.set(false);
    }
  }
}
