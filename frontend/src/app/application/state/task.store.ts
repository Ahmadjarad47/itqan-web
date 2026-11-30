import { computed, inject, Injectable, signal } from '@angular/core';
import { Attachment, EntityId, RejectReason, TaskProgressEntry, TaskStatus, WorkTask } from '@domain/models';
import { TaskDraft, TaskRepository } from '@domain/ports/repositories';
import { DepartmentTaskReport, ManagedTaskPage, NodeTaskCount, NodeTaskPage, TaskPage, TaskTab } from '@domain/ports/task-board';
import { canTransition, nowIso } from '@domain/rules';
import { AuthorizationService } from '../auth/authorization.service';
import { AttachmentStore } from './attachment.store';
import { RemoteEntityStore } from './entity-store';

export type NewTask = TaskDraft;

/** Tasks sent to employees. The server keeps the lifecycle and the link with the routing operation or purchase stage. */
@Injectable({ providedIn: 'root' })
export class TaskStore extends RemoteEntityStore<WorkTask, TaskDraft> {
  protected readonly repository = inject(TaskRepository);
  private readonly auth = inject(AuthorizationService);
  private readonly files = inject(AttachmentStore);

  /** Goes up when someone posts in a chat; an open conversation reads its messages again. */
  readonly messagesRevision = signal(0);

  messagesChanged(): void {
    this.messagesRevision.update((n) => n + 1);
  }

  /** Goes up after every change, here or by someone else: the open lists and counts are read again. */
  readonly revision = signal(0);

  /** One page of the manager's board; its tasks are remembered, so they can be opened, archived and re-sent. */
  async searchManaged(tab: TaskTab, page: number, pageSize: number): Promise<ManagedTaskPage> {
    const result = await this.tasks.searchManaged(tab, page, pageSize);
    this.remember(result.items);
    return result;
  }

  /** The signed-in employee's open tasks, read from the server and remembered. */
  async mineOpen(): Promise<readonly WorkTask[]> {
    const open = await this.tasks.mineOpen();
    this.remember(open);
    return open;
  }

  async mineCompleted(page: number, pageSize: number): Promise<TaskPage> {
    const result = await this.tasks.mineCompleted(page, pageSize);
    this.remember(result.items);
    return result;
  }

  departmentReport(): Promise<DepartmentTaskReport[]> {
    return this.tasks.departmentReport();
  }

  nodeCounts(projectId: EntityId): Promise<NodeTaskCount[]> {
    return this.tasks.nodeCounts(projectId);
  }

  nodeTasks(nodeId: EntityId, page: number, pageSize: number): Promise<NodeTaskPage> {
    return this.tasks.nodeTasks(nodeId, page, pageSize);
  }

  override async syncOne(id: EntityId, action: 'created' | 'updated' | 'deleted'): Promise<void> {
    await super.syncOne(id, action);
    this.revision.update((n) => n + 1);
  }

  protected override reportsChanged(): void {
    this.revision.update((n) => n + 1);
    super.reportsChanged();
  }

  private get tasks(): TaskRepository {
    return this.repository as TaskRepository;
  }

  readonly sorted = computed(() => [...this.all()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  readonly active = computed(() => this.sorted().filter((task) => !task.archived));
  readonly archived = computed(() => this.sorted().filter((task) => task.archived));

  /** A manager sees every task; an employee sees their own. */
  protected override fetchAll(): Promise<WorkTask[]> {
    return this.auth.can('tasks.manage') ? this.repository.listManaged() : this.repository.listMine();
  }

  forAssignee(employeeId: EntityId): readonly WorkTask[] {
    return this.active().filter((task) => task.assigneeId === employeeId);
  }

  protected override normalize(task: WorkTask): WorkTask {
    return { ...task, messages: task.messages ?? [], chatReadAt: task.chatReadAt ?? {} };
  }

  /** Neither a command's reply nor a list carries the files or the chat: keep the ones on screen. */
  protected override merge(saved: WorkTask, current: WorkTask | undefined): WorkTask {
    if (!current) return saved;
    return {
      ...saved,
      attachments: current.attachments ?? saved.attachments,
      messages: saved.messages.length ? saved.messages : current.messages,
    };
  }

  create(data: NewTask): Promise<WorkTask> {
    return this.add(data);
  }

  /** accepted → active → completed. Returns false when the move is not allowed from the task's current status. */
  transition(id: EntityId, status: TaskStatus, note = ''): boolean {
    const task = this.find(id);
    if (!task || !canTransition(task.status, status)) return false;
    const change = { status, history: [...task.history, { status, at: nowIso(), note }] };
    switch (status) {
      case 'accepted':
        this.command(id, change, (latest) => this.repository.accept(latest));
        return true;
      case 'active':
        this.command(id, change, (latest) => this.repository.start(latest));
        return true;
      case 'completed':
        this.command(id, change, (latest) => this.repository.complete(latest));
        return true;
      default:
        return false;
    }
  }

  /** The assignee returns the task with a reason. */
  reject(id: EntityId, reason: RejectReason, note: string): boolean {
    const task = this.find(id);
    if (!task || !canTransition(task.status, 'rejected')) return false;
    this.command(
      id,
      { status: 'rejected', rejectReason: reason, rejectNote: note, history: [...task.history, { status: 'rejected', at: nowIso(), note }] },
      (latest) => this.repository.returnTask(latest, reason, note),
    );
    return true;
  }

  /** Manager re-sends a returned task, optionally to another department/person. */
  reassign(id: EntityId, departmentId: EntityId, assigneeId: EntityId): void {
    this.command(id, { departmentId, assigneeId, rejectReason: null, rejectNote: '', status: 'sent' }, (latest) =>
      this.repository.resend(latest, departmentId, assigneeId, 'إعادة إسناد'),
    );
  }

  /** Logs a batch of work (only while the task is active). The server also raises the operation's progress. */
  addProgress(id: EntityId, entry: Omit<TaskProgressEntry, 'id' | 'at'>): WorkTask | undefined {
    return this.command(
      id,
      (task) => ({ ...task, progress: [...task.progress, { ...entry, id: `pending-${task.progress.length}`, at: nowIso() }] }),
      (latest) => this.repository.logProgress(latest, entry.completedQuantity, entry.qualityOk, entry.note),
    );
  }

  /** Reads the chat of one task (when its conversation opens). */
  async loadMessages(id: EntityId): Promise<void> {
    if (!this.find(id)) return;
    try {
      const messages = await this.repository.messages(id);
      const task = this.find(id);
      if (task) this.replaceLocal(id, { ...task, messages });
    } catch {
      // The chat is read again the next time it opens.
    }
  }

  /** Reads the task's files (when its drawer opens or someone attaches or removes one). */
  async loadFiles(id: EntityId): Promise<void> {
    if (!this.find(id)) return;
    try {
      const attachments = await this.files.list({ type: 'task', id });
      const task = this.find(id);
      if (task) this.replaceLocal(id, { ...task, attachments });
    } catch {
      // The list is read again the next time the drawer opens.
    }
  }

  /** Uploads the picked files to the task; they show once the server has them. Returns how many were accepted. */
  async addFiles(id: EntityId, picked: readonly Attachment[]): Promise<number> {
    const saved = await this.files.upload({ type: 'task', id }, picked);
    const task = this.find(id); // read after the upload: the task may have changed meanwhile
    if (saved.length && task) this.replaceLocal(id, { ...task, attachments: [...(task.attachments ?? []), ...saved] });
    return saved.length;
  }

  async removeFile(id: EntityId, attachmentId: EntityId): Promise<void> {
    const task = this.find(id);
    const file = task?.attachments?.find((a) => a.id === attachmentId);
    if (task && file && (await this.files.remove(file))) {
      this.replaceLocal(id, { ...task, attachments: (this.find(id)?.attachments ?? []).filter((a) => a.id !== attachmentId) });
    }
  }

  async postMessage(id: EntityId, authorId: EntityId, text: string): Promise<void> {
    const body = text.trim();
    if (!body) return;
    try {
      const message = await this.repository.postMessage(id, body);
      const task = this.find(id);
      if (task) this.replaceLocal(id, { ...task, messages: [...task.messages, message], unread: 0, chatReadAt: { ...task.chatReadAt, [authorId]: nowIso() } });
    } catch (error) {
      await this.recover(error, [id]);
    }
  }

  markChatRead(id: EntityId, userId: EntityId): void {
    const task = this.find(id);
    if (!task || !userId || !(task.unread ?? 0)) return;
    this.replaceLocal(id, { ...task, unread: 0, chatReadAt: { ...task.chatReadAt, [userId]: nowIso() } });
    void this.repository.markRead(id).catch(() => undefined);
  }

  /** Opening a new task clears the assignee's «new task» notice. */
  markSeen(id: EntityId): void {
    if (this.find(id)?.seenByAssignee === false) this.command(id, { seenByAssignee: true }, (latest) => this.repository.seen(latest));
  }

  setArchived(id: EntityId, archived: boolean): void {
    this.command(id, { archived }, (latest) => this.repository.setArchived(latest, archived));
  }

  /** The server removed these components' tasks with them: drop them from the screen only. */
  removeForNodes(nodeIds: readonly EntityId[]): void {
    const ids = new Set(nodeIds);
    this.state.update((items) => items.filter((task) => !task.nodeId || !ids.has(task.nodeId)));
  }
}
