import { Injectable } from '@angular/core';
import { EntityId, IsoDate, IsoDateTime, PurchaseStageKey, RejectReason, TaskKind, TaskMessage, TaskStatus, WorkTask } from '@domain/models';
import { TaskDraft, TaskRepository } from '@domain/ports/repositories';
import { DepartmentTaskReport, ManagedTaskPage, NodeTaskCount, NodeTaskPage, TaskCounts, TaskPage, TaskTab } from '@domain/ports/task-board';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api-error';
import { HttpRepository, ifMatch, PagedDto } from '../http-repository';
import { MAX_PAGES, readPages } from '../load-limits';

interface TaskDto {
  id: string;
  number: string;
  kind: TaskKind;
  projectId: string | null;
  nodeId: string | null;
  operationId: string | null;
  purchaseId: string | null;
  purchaseStage: string | null;
  title: string;
  description?: string;
  createdById?: string | null;
  departmentId: string;
  assigneeId: string;
  startDate: IsoDate;
  endDate: IsoDate;
  notes?: string;
  status: TaskStatus;
  archived: boolean;
  seenByAssignee: boolean;
  rejectReason: RejectReason | null;
  rejectNote?: string;
  targetQuantity: number;
  unread?: number;
  context?: string | null;
  projectCode?: string | null;
  nodeCode?: string | null;
  nodeName?: string | null;
  operationSequence?: number | null;
  purchaseNumber?: string | null;
  createdByName?: string | null;
  assigneeName?: string | null;
  departmentName?: string | null;
  progressEntries?: { id: string; at: IsoDateTime; completedQuantity: number; qualityOk: boolean; note: string }[];
  history?: { status: TaskStatus; at: IsoDateTime; note: string }[];
  createdAt: IsoDateTime;
  version?: number;
}

interface MessageDto {
  id: string;
  authorId: string;
  at: IsoDateTime;
  text: string;
}

const toKebab = (key: string) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const toCamel = (key: string) => key.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

@Injectable({ providedIn: 'root' })
export class HttpTaskRepository extends HttpRepository<WorkTask, TaskDto, TaskDraft> implements TaskRepository {
  protected readonly path = '/tasks';
  // The list carries every record in full (one call, `?view=full`).
  protected override readonly fullList = true;

  protected fromDto(dto: TaskDto): WorkTask {
    return {
      id: dto.id,
      number: dto.number,
      kind: dto.kind,
      projectId: dto.projectId,
      nodeId: dto.nodeId,
      operationId: dto.operationId,
      purchaseId: dto.purchaseId,
      purchaseStage: dto.purchaseStage ? (toCamel(dto.purchaseStage) as PurchaseStageKey) : null,
      title: dto.title ?? '',
      description: dto.description ?? '',
      createdById: dto.createdById ?? null,
      messages: [],
      chatReadAt: {},
      departmentId: dto.departmentId,
      assigneeId: dto.assigneeId,
      start: dto.startDate,
      end: dto.endDate,
      notes: dto.notes ?? '',
      status: dto.status,
      archived: dto.archived,
      seenByAssignee: dto.seenByAssignee,
      rejectReason: dto.rejectReason,
      rejectNote: dto.rejectNote ?? '',
      targetQuantity: dto.targetQuantity,
      progress: (dto.progressEntries ?? []).map((p) => ({ id: p.id, at: p.at, completedQuantity: p.completedQuantity, qualityOk: p.qualityOk, note: p.note ?? '' })),
      history: (dto.history ?? []).map((h) => ({ status: h.status, at: h.at, note: h.note ?? '' })),
      createdAt: dto.createdAt,
      unread: dto.unread,
      context: dto.context ?? undefined,
      projectCode: dto.projectCode ?? undefined,
      nodeCode: dto.nodeCode ?? undefined,
      nodeName: dto.nodeName ?? undefined,
      operationSequence: dto.operationSequence ?? undefined,
      purchaseNumber: dto.purchaseNumber ?? undefined,
      createdByName: dto.createdByName ?? undefined,
      assigneeName: dto.assigneeName ?? undefined,
      departmentName: dto.departmentName ?? undefined,
      version: dto.version,
    };
  }

  protected toCreate(draft: TaskDraft): unknown {
    return {
      kind: draft.kind,
      projectId: draft.projectId,
      nodeId: draft.nodeId,
      operationId: draft.operationId,
      purchaseStage: draft.purchaseStage ? toKebab(draft.purchaseStage) : null,
      title: draft.title,
      description: draft.description,
      departmentId: draft.departmentId,
      assigneeId: draft.assigneeId,
      startDate: draft.start,
      endDate: draft.end,
      notes: draft.notes,
      targetQuantity: draft.targetQuantity,
    };
  }

  protected toUpdate(): unknown {
    throw new Error('A task is changed through its own commands.');
  }

  /** The manager's list: active and archived tasks, each in full. */
  async listManaged(): Promise<WorkTask[]> {
    const lists = await Promise.all([false, true].map((archived) => this.readManaged(archived)));
    return lists.flat().map((dto) => this.fromDto(dto));
  }

  /** The caller's own tasks, each in full. */
  async listMine(): Promise<WorkTask[]> {
    const own = await firstValueFrom(this.http.get<TaskDto[]>(this.url('/mine?view=full')));
    return own.map((dto) => this.fromDto(dto));
  }

  async searchManaged(tab: TaskTab, page: number, pageSize: number): Promise<ManagedTaskPage> {
    const params = new URLSearchParams({ view: 'full', page: String(page), pageSize: String(pageSize), archived: String(tab === 'archived') });
    if (tab !== 'all' && tab !== 'archived') params.set('status', tab);
    const reply = await firstValueFrom(this.http.get<{ counts: TaskCounts; page: PagedDto<TaskDto> }>(this.url(`?${params}`)));
    return { ...this.pageOf(reply.page), counts: reply.counts };
  }

  async mineOpen(): Promise<WorkTask[]> {
    const own = await firstValueFrom(this.http.get<TaskDto[]>(this.url('/mine?view=full&open=true')));
    return own.map((dto) => this.fromDto(dto));
  }

  async mineCompleted(page: number, pageSize: number): Promise<TaskPage> {
    return this.pageOf(await firstValueFrom(this.http.get<PagedDto<TaskDto>>(this.url(`/mine/completed?page=${page}&pageSize=${pageSize}`))));
  }

  departmentReport(): Promise<DepartmentTaskReport[]> {
    return firstValueFrom(this.http.get<DepartmentTaskReport[]>(this.url('/report/departments')));
  }

  nodeCounts(projectId: EntityId): Promise<NodeTaskCount[]> {
    return firstValueFrom(this.http.get<NodeTaskCount[]>(`${API_BASE}/projects/${projectId}/task-counts`));
  }

  nodeTasks(nodeId: EntityId, page: number, pageSize: number): Promise<NodeTaskPage> {
    return firstValueFrom(this.http.get<NodeTaskPage>(`${API_BASE}/nodes/${nodeId}/tasks?page=${page}&pageSize=${pageSize}`));
  }

  private pageOf(dto: PagedDto<TaskDto>): TaskPage {
    return { items: dto.items.map((item) => this.fromDto(item)), page: dto.page, pageSize: dto.pageSize, total: dto.total };
  }

  seen(task: WorkTask): Promise<WorkTask> {
    return this.postThenRead(task, 'seen');
  }

  accept(task: WorkTask): Promise<WorkTask> {
    return this.command(task, 'accept');
  }

  start(task: WorkTask): Promise<WorkTask> {
    return this.command(task, 'start');
  }

  complete(task: WorkTask): Promise<WorkTask> {
    return this.command(task, 'complete');
  }

  logProgress(task: WorkTask, completedQuantity: number, qualityOk: boolean, note: string): Promise<WorkTask> {
    return this.command(task, 'progress', { completedQuantity, qualityOk, note });
  }

  returnTask(task: WorkTask, reason: RejectReason, note: string): Promise<WorkTask> {
    return this.command(task, 'return', { reason, note });
  }

  resend(task: WorkTask, departmentId: EntityId, assigneeId: EntityId, note: string): Promise<WorkTask> {
    return this.command(task, 'resend', { departmentId, assigneeId, note });
  }

  async setArchived(task: WorkTask, archived: boolean): Promise<WorkTask> {
    return this.fromDto(await firstValueFrom(this.http.put<TaskDto>(this.url(`/${task.id}/archived`), { archived }, { headers: ifMatch(await this.versionOf(task)) })));
  }

  async messages(taskId: EntityId): Promise<TaskMessage[]> {
    const list = await firstValueFrom(this.http.get<MessageDto[]>(this.url(`/${taskId}/messages`)));
    return list.map((m) => ({ id: m.id, authorId: m.authorId, at: m.at, text: m.text }));
  }

  async postMessage(taskId: EntityId, text: string): Promise<TaskMessage> {
    const m = await firstValueFrom(this.http.post<MessageDto>(this.url(`/${taskId}/messages`), { text }));
    return { id: m.id, authorId: m.authorId, at: m.at, text: m.text };
  }

  async markRead(taskId: EntityId): Promise<void> {
    await firstValueFrom(this.http.post<void>(this.url(`/${taskId}/messages/read`), null));
  }

  private async readManaged(archived: boolean): Promise<TaskDto[]> {
    return readPages(this.coverage, archived ? 'tasks-archived' : 'tasks', MAX_PAGES, async (page) => {
      const result = await firstValueFrom(this.http.get<{ page: PagedDto<TaskDto> }>(`${API_BASE}/tasks?view=full&archived=${archived}&page=${page}&pageSize=200`));
      return result.page;
    });
  }

  private async command(task: WorkTask, action: string, body: unknown = null): Promise<WorkTask> {
    return this.fromDto(await firstValueFrom(this.http.post<TaskDto>(this.url(`/${task.id}/${action}`), body, { headers: ifMatch(await this.versionOf(task)) })));
  }

  /** Commands without If-Match still move the task's version, so the task is read again. */
  private async postThenRead(task: WorkTask, action: string): Promise<WorkTask> {
    await firstValueFrom(this.http.post<unknown>(this.url(`/${task.id}/${action}`), null));
    return this.get(task.id);
  }
}
