import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, model, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthorizationService } from '@application/auth/authorization.service';
import { BomStore } from '@application/state/bom.store';
import { PagedQuery } from '@application/state/paged-query';
import { TaskStore } from '@application/state/task.store';
import { EntityId } from '@domain/models';
import { NodeTaskRow } from '@domain/ports/task-board';
import { ArDatePipe } from '@shared/pipes/format.pipes';
import { Avatar } from '@shared/ui/avatar/avatar';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';
import { Pager } from '@shared/ui/pager/pager';
import { ProgressBar } from '@shared/ui/progress/progress';
import { TaskStatusBadge } from '../../tasks/shared/task-status-badge';

/** Tasks assigned on a product-tree item and on the components below it. */
@Component({
  selector: 'app-node-tasks-dialog',
  imports: [RouterLink, Modal, Icon, Avatar, EmptyState, ProgressBar, TaskStatusBadge, ArDatePipe, Pager],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [(open)]="open" title="المهام الموكلة داخل العنصر" [subtitle]="subtitle()" width="640px">
      <div class="list">
        @for (t of list.items(); track t.id) {
          <article class="task">
            <div class="row">
              <span class="code">{{ t.number }}</span>
              <strong class="title">{{ t.title }}</strong>
              <span class="spacer"></span>
              <app-task-status-badge [status]="t.status" />
            </div>
            <div class="meta">
              @if (t.nodeId !== nodeId() && componentOf(t); as component) {
                <span class="subtle"><app-icon name="layers" [size]="12" /> {{ component.code }} — {{ component.name }}</span>
              }
              <span class="who">
                @if (t.assigneeName) {
                  <app-avatar [name]="t.assigneeName" [size]="22" />
                }
                {{ t.assigneeName || '—' }}
              </span>
              <span class="num subtle">{{ t.startDate | arDate: 'short' }} ← {{ t.endDate | arDate: 'short' }}</span>
              @if (t.overdue) {
                <span class="badge badge--danger">متأخرة</span>
              }
            </div>
            <app-progress-bar [value]="t.progress" [height]="5" />
          </article>
        } @empty {
          @if (list.error(); as error) {
            <p class="subtle" role="alert">{{ error }} <button type="button" class="btn btn--sm" (click)="list.reload()">إعادة المحاولة</button></p>
          } @else if (list.loading() || !list.answered()) {
            <p class="subtle" role="status">جارٍ التحميل…</p>
          } @else {
            <app-empty-state icon="clipboard" title="لا توجد مهام موكلة" text="لم تُسند أي مهمة على هذا العنصر أو مكوناته الفرعية بعد." />
          }
        }
      </div>
      @if (list.total() > list.pageSize) {
        <app-pager [waiting]="list.waiting()" [page]="list.page()" [pageSize]="list.pageSize" [total]="list.total()" (pageChange)="list.goTo($event)" />
      }
      <ng-container modal-actions>
        @if (canManage()) {
          <a class="btn" routerLink="/tasks/manage" (click)="open.set(false)"><app-icon name="clipboard" [size]="16" /> إدارة المهام</a>
        }
        <button type="button" class="btn btn--primary" (click)="open.set(false)">إغلاق</button>
      </ng-container>
    </app-modal>
  `,
  styles: `
    .list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .task {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px;
      border: 1px solid var(--border);
      border-radius: var(--radius);
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 14px;
      font-size: 12.5px;
    }
    .who {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
  `,
})
export class NodeTasksDialog {
  private readonly bom = inject(BomStore);
  private readonly tasks = inject(TaskStore);
  private readonly auth = inject(AuthorizationService);

  readonly open = model(false);
  readonly nodeId = input<EntityId | null>(null);

  protected readonly canManage = computed(() => this.auth.can('tasks.manage'));
  protected readonly node = computed(() => this.bom.find(this.nodeId()));
  protected readonly subtitle = computed(() => {
    const node = this.node();
    return node ? `${node.code} — ${node.name} (مع المكونات الفرعية)` : '';
  });

  /** One page of the component's tasks (and those below it), from the server. */
  protected readonly list = new PagedQuery<{ nodeId: EntityId }, NodeTaskRow>({ nodeId: '' }, 20, (filter, page, size) =>
    this.tasks.nodeTasks(filter.nodeId, page, size),
  );

  constructor() {
    effect(() => {
      const nodeId = this.nodeId();
      this.tasks.revision();
      if (!this.open() || !nodeId) return;
      untracked(() => (this.list.filter().nodeId === nodeId ? void this.list.reload() : this.list.patch({ nodeId })));
    });
    inject(DestroyRef).onDestroy(() => this.list.destroy());
  }

  protected componentOf(task: NodeTaskRow) {
    return this.bom.find(task.nodeId);
  }
}
