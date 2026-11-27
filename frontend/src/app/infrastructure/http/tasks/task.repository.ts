import { Injectable } from '@angular/core';
import { EntityId, IsoDate, IsoDateTime, PurchaseStageKey, RejectReason, TaskKind, TaskMessage, TaskStatus, WorkTask } from '@domain/models';
import { TaskDraft, TaskRepository } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api-error';
import { HttpRepository, ifMatch, PagedDto } from '../http-repository';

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
  // The list leaves out the history, the progress entries, the notes and who created the task: every task is read in full.
  protected override readonly listIsSummary = true;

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

  /** The manager's list: active and archived tasks. */
  async listManaged(): Promise<WorkTask[]> {
    const lists = await Promise.all([false, true].map((archived) => this.readManaged(archived)));
    return Promise.all(lists.flat().map((task) => this.get(task.id)));
  }

  /** The caller's own tasks. */
  async listMine(): Promise<WorkTask[]> {
    const own = await firstValueFrom(this.http.get<TaskDto[]>(this.url('/mine')));
    return Promise.all(own.map((task) => this.get(task.id)));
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
    const items: TaskDto[] = [];
    let page = 1;
    for (;;) {
      const result = await firstValueFrom(this.http.get<{ page: PagedDto<TaskDto> }>(`${API_BASE}/tasks?archived=${archived}&page=${page}&pageSize=200`));
      items.push(...result.page.items);
      if (!result.page.hasNextPage) break;
      page++;
    }
    return items;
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
