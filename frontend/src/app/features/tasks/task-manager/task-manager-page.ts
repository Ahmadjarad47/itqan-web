import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ProjectInsightsQuery } from '@application/queries/project-insights.query';
import { TaskViewQuery } from '@application/queries/task-view.query';
import { AuthorizationService } from '@application/auth/authorization.service';
import { PagedQuery } from '@application/state/paged-query';
import { BomStore } from '@application/state/bom.store';
import { DepartmentStore, EmployeeStore } from '@application/state/organization.store';
import { ProjectStore } from '@application/state/project.store';
import { RoutingStore, WorkstationStore } from '@application/state/routing.store';
import { TaskStore } from '@application/state/task.store';
import { ToastService } from '@core/feedback/toast.service';
import { PurchaseStore } from '@application/state/purchase.store';
import { SessionStore } from '@application/state/session.store';
import {
  EntityId,
  PurchaseStageKey,
  REJECT_REASON_LABELS,
  TASK_STATUS_LABELS,
  TaskKind,
  WorkTask,
} from '@domain/models';
import { DepartmentTaskReport, TaskCounts, TaskTab } from '@domain/ports/task-board';
import { PURCHASE_STAGES, todayIso, unreadMessages } from '@domain/rules';
import { TaskChat } from '../shared/task-chat';
import { TaskFiles } from '../shared/task-files';

type TaskScope = 'project' | 'standalone';
import { ArDatePipe, NumPipe, ArCountPipe } from '@shared/pipes/format.pipes';
import { Avatar } from '@shared/ui/avatar/avatar';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { Pager } from '@shared/ui/pager/pager';
import { ProgressBar } from '@shared/ui/progress/progress';
import { StatCard } from '@shared/ui/stat-card/stat-card';
import { TaskStatusBadge } from '../shared/task-status-badge';

import { FormDraft } from '@shared/ui/form-draft/form-draft';

@Component({
  selector: 'app-task-manager-page',
  imports: [ArCountPipe, ReactiveFormsModule, FormDraft, PageHeader, StatCard, Icon, Modal, Avatar, EmptyState, ProgressBar, TaskStatusBadge, TaskChat, TaskFiles, ArDatePipe, NumPipe, Pager],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './task-manager-page.html',
  styleUrl: './task-manager-page.scss',
})
export class TaskManagerPage {
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthorizationService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly tasks = inject(TaskStore);
  private readonly views = inject(TaskViewQuery);
  private readonly bom = inject(BomStore);
  private readonly routing = inject(RoutingStore);
  private readonly workstations = inject(WorkstationStore);
  private readonly insights = inject(ProjectInsightsQuery);
  private readonly purchases = inject(PurchaseStore);
  private readonly session = inject(SessionStore);
  protected readonly projects = inject(ProjectStore);
  protected readonly departments = inject(DepartmentStore);
  protected readonly employees = inject(EmployeeStore);

  protected readonly rejectLabels = REJECT_REASON_LABELS;
  protected readonly creating = signal(false);
  protected readonly reassigning = signal<WorkTask | null>(null);
  protected readonly reassignOpen = signal(false);
  protected readonly reassignDept = signal('');
  protected readonly reassignEmployee = signal('');

  protected readonly filters: { key: TaskTab; label: string }[] = [
    { key: 'all', label: 'الكل' },
    { key: 'sent', label: 'مُرسلة' },
    { key: 'accepted', label: 'مقبولة' },
    { key: 'active', label: 'نشطة' },
    { key: 'rejected', label: 'مُعادة' },
    { key: 'completed', label: 'مكتملة' },
    { key: 'archived', label: 'الأرشيف' },
  ];

  /** Counted by the server over every task. */
  protected readonly counts = signal<TaskCounts | undefined>(undefined);
  /** One page of the chosen tab, newest first. */
  protected readonly list = new PagedQuery<{ tab: TaskTab }, WorkTask>({ tab: 'all' }, 25, async ({ tab }, page, size) => {
    const result = await this.tasks.searchManaged(tab, page, size);
    this.counts.set(result.counts);
    return result;
  });

  protected readonly rows = computed(() =>
    // The held copy shows a change made here before the page is read again.
    this.list.items().map((task) => this.views.view(this.tasks.find(task.id) ?? task)),
  );

  /** Aggregated report merging data reported from employee screens, added up by the server. */
  protected readonly report = signal<readonly DepartmentTaskReport[]>([]);

  protected readonly kpis = computed(() => {
    const counts = this.counts();
    return {
      open: counts ? counts.all - counts.completed : null,
      active: counts?.active ?? null,
      overdue: counts?.overdue ?? null,
      returned: counts?.rejected ?? null,
    };
  });

  private refresh(): void {
    void this.list.reload();
    this.tasks
      .departmentReport()
      .then((rows) => this.report.set(rows))
      .catch(() => this.report.set([]));
  }

  /** The dialog's lists may not be among those read at start-up: read them for the chosen project and component. */
  private readProject(projectId: string): void {
    if (projectId && this.auth.can('projects.view')) void this.bom.loadProject(projectId).catch(() => this.dialogReadFailed());
  }

  private readComponent(nodeId: string): void {
    if (!nodeId) return;
    if (this.auth.can('production.view')) void this.routing.reloadNode(nodeId).catch(() => this.dialogReadFailed());
    if (this.auth.can('procurement.view')) void this.purchases.loadForNode(nodeId).catch(() => this.dialogReadFailed());
  }

  private dialogReadFailed(): void {
    this.toast.error('تعذّر تحميل خيارات المهمة', 'أعد اختيار المشروع أو المكون.');
  }

  // ---- New task flow: scope & activity → department & person → dates & notes → send
  protected readonly form = this.fb.group({
    scope: ['project' as TaskScope],
    projectId: [''],
    nodeId: [''],
    /** 'op:<operationId>' | 'pr:<stageKey>' | 'custom' */
    activity: [''],
    title: [''],
    description: [''],
    departmentId: ['', Validators.required],
    assigneeId: ['', Validators.required],
    start: [todayIso(), Validators.required],
    end: [todayIso(), Validators.required],
    targetQuantity: [1, [Validators.required, Validators.min(1)]],
    notes: [''],
  });

  protected readonly formValue = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  protected readonly nodeOptions = computed(() => {
    const projectId = this.formValue().projectId;
    if (!projectId) return [];
    const tree = this.bom.tree();
    return this.bom
      .all()
      .filter((n) => n.projectId === projectId)
      .sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }))
      .map((node) => ({ node, level: tree.level(node.id) }));
  });

  protected readonly selectedNode = computed(() => this.bom.find(this.formValue().nodeId));

  /** Work related to the selected component: its manufacturing route and its purchase flow. */
  protected readonly activityOptions = computed(() => {
    const nodeId = this.formValue().nodeId ?? '';
    const operations = this.routing.forNode(nodeId).filter((op) => !op.completed);
    const request = this.purchases.byNode().get(nodeId);
    const stages = request ? PURCHASE_STAGES.filter((def) => !request.stages.find((s) => s.key === def.key)?.done) : [];
    return { operations, request, stages };
  });

  protected readonly isCustom = computed(() => this.formValue().scope === 'standalone' || this.formValue().activity === 'custom');
  protected readonly employeeOptions = computed(() => this.employees.inDepartment(this.formValue().departmentId || null));

  // ---- Task details & chat
  protected readonly selectedId = signal<EntityId | null>(null);
  protected readonly detailOpen = signal(false);
  protected readonly selected = computed(() => {
    const task = this.tasks.find(this.selectedId());
    return task ? this.views.view(task) : undefined;
  });
  protected readonly statusLabels = TASK_STATUS_LABELS;

  constructor() {
    let first = true;
    // Whenever tasks or their chats change (here or by someone else) the shown page and the report are read again, at most once a second.
    effect((onCleanup) => {
      this.tasks.revision();
      this.tasks.messagesRevision();
      const timer = setTimeout(() => untracked(() => this.refresh()), first ? 0 : 1000);
      first = false;
      onCleanup(() => clearTimeout(timer));
    });
    inject(DestroyRef).onDestroy(() => this.list.destroy());

    const controls = this.form.controls;
    controls.scope.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.form.patchValue({ projectId: '', nodeId: '', activity: '', targetQuantity: 1 });
    });
    controls.projectId.valueChanges.pipe(takeUntilDestroyed()).subscribe((projectId) => {
      controls.nodeId.setValue('');
      this.readProject(projectId);
    });
    controls.nodeId.valueChanges.pipe(takeUntilDestroyed()).subscribe((nodeId) => {
      controls.activity.setValue('');
      this.readComponent(nodeId);
    });
    controls.activity.valueChanges.pipe(takeUntilDestroyed()).subscribe((activity) => this.applyActivityDefaults(activity));
    controls.departmentId.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => controls.assigneeId.setValue(''));
  }

  private applyActivityDefaults(activity: string): void {
    const nodeId = this.form.controls.nodeId.value;
    if (activity.startsWith('op:')) {
      const op = this.routing.find(activity.slice(3));
      if (!op) return;
      const dept = this.workstations.find(op.workstationId)?.departmentId;
      this.form.patchValue({
        start: op.earliestStart,
        end: op.latestFinish,
        targetQuantity: this.insights.lotSize(nodeId),
        ...(dept ? { departmentId: dept } : {}),
      });
    } else if (activity.startsWith('pr:')) {
      const dept = this.departments.all().find((d) => d.name.includes('المشتريات'));
      this.form.patchValue({ targetQuantity: 1, ...(dept ? { departmentId: dept.id } : {}) });
    } else if (activity === 'custom') {
      this.form.patchValue({ targetQuantity: 1 });
    }
  }

  protected openCreate(): void {
    this.form.reset({ scope: 'project', start: todayIso(), end: todayIso(), targetQuantity: 1 });
    this.creating.set(true);
  }

  protected async send(): Promise<void> {
    const value = this.form.getRawValue();
    const standalone = value.scope === 'standalone';
    const missing =
      this.form.invalid ||
      (!standalone && (!value.projectId || !value.nodeId || !value.activity)) ||
      (this.isCustom() && !value.title.trim());
    if (missing) {
      this.form.markAllAsTouched();
      this.toast.warning('أكمل الحقول المطلوبة', this.isCustom() && !value.title.trim() ? 'أدخل عنوان المهمة' : undefined);
      return;
    }
    if (value.end < value.start) {
      this.toast.warning('تاريخ النهاية قبل تاريخ البداية');
      return;
    }
    const activity = standalone ? 'custom' : value.activity;
    const kind: TaskKind = activity.startsWith('op:') ? 'operation' : activity.startsWith('pr:') ? 'purchase' : 'custom';
    const task = await this.tasks.create({
      kind,
      projectId: standalone ? null : value.projectId,
      nodeId: standalone ? null : value.nodeId,
      operationId: kind === 'operation' ? activity.slice(3) : null,
      purchaseId: kind === 'purchase' ? (this.activityOptions().request?.id ?? null) : null,
      purchaseStage: kind === 'purchase' ? (activity.slice(3) as PurchaseStageKey) : null,
      title: kind === 'custom' ? value.title.trim() : '',
      description: value.description.trim(),
      createdById: this.session.userId() || null,
      departmentId: value.departmentId,
      assigneeId: value.assigneeId,
      start: value.start,
      end: value.end,
      notes: value.notes,
      targetQuantity: kind === 'operation' ? value.targetQuantity : 1,
    }).catch((error: Error) => {
      this.toast.error('تعذّر إرسال المهمة', error.message);
      return null;
    });
    if (!task) return;
    this.creating.set(false);
    this.toast.success('تم إرسال المهمة', `${task.number} إلى ${this.employees.find(task.assigneeId)?.name}`);
  }

  protected openTask(id: EntityId): void {
    this.selectedId.set(id);
    this.detailOpen.set(true);
  }

  protected unread(task: WorkTask): number {
    return unreadMessages(task, this.session.userId());
  }

  protected archive(id: EntityId, archived: boolean): void {
    this.tasks.setArchived(id, archived);
    this.toast.info(archived ? 'تمت أرشفة المهمة' : 'تمت استعادة المهمة');
  }

  protected openReassign(task: WorkTask): void {
    this.reassigning.set(task);
    this.reassignDept.set(task.departmentId);
    this.reassignEmployee.set('');
    this.reassignOpen.set(true);
  }

  protected confirmReassign(): void {
    const task = this.reassigning();
    if (!task || !this.reassignEmployee()) return;
    this.tasks.reassign(task.id, this.reassignDept(), this.reassignEmployee());
    this.reassignOpen.set(false);
    this.toast.success('أُعيد إرسال المهمة', this.employees.find(this.reassignEmployee())?.name);
  }
}
