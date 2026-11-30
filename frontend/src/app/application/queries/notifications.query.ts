import { computed, DestroyRef, inject, Injectable } from '@angular/core';
import { NotificationKind } from '@domain/ports/overview.gateway';
import { OverviewStore } from '../state/overview.store';

export interface AppNotification {
  readonly id: string;
  readonly icon: string;
  readonly tone: 'info' | 'warning' | 'danger' | 'success';
  readonly title: string;
  readonly text: string;
  readonly link: string;
}

/** Overdue dates pass without any change being saved, so the bell is also read again on its own. */
export const NOTIFICATIONS_POLL_MS = 60_000;

const LOOKS: Record<NotificationKind, Pick<AppNotification, 'icon' | 'tone'> & { link: (targetId: string) => string }> = {
  'task-new': { icon: 'clipboard', tone: 'info', link: () => '/tasks/mine' },
  'chat-mine': { icon: 'message', tone: 'info', link: () => '/tasks/mine' },
  'chat-managed': { icon: 'message', tone: 'info', link: () => '/tasks/manage' },
  'task-rejected': { icon: 'undo', tone: 'warning', link: () => '/tasks/manage' },
  'purchase-quality': { icon: 'shield', tone: 'danger', link: (id) => `/procurement/requests/${id}` },
  'purchase-late': { icon: 'truck', tone: 'danger', link: (id) => `/procurement/requests/${id}` },
  'operation-late': { icon: 'clock', tone: 'warning', link: (id) => `/production/routing/${id}` },
  'stock-low': { icon: 'warehouse', tone: 'warning', link: (id) => `/warehouse/items/${id}` },
};

/** The bell: what needs the signed-in employee, found by the server among everything they may see. */
@Injectable({ providedIn: 'root' })
export class NotificationsQuery {
  private readonly report = inject(OverviewStore).notifications;

  /** The first alerts of each kind. */
  readonly items = computed<AppNotification[]>(() =>
    (this.report.data()?.items ?? []).map((n) => ({
      id: `${n.kind}-${n.id}`,
      icon: LOOKS[n.kind].icon,
      tone: LOOKS[n.kind].tone,
      title: n.title,
      text: n.text,
      link: LOOKS[n.kind].link(n.targetId),
    })),
  );

  /** Every alert, including the ones the list leaves out. */
  readonly total = computed(() => this.report.data()?.total ?? 0);
  readonly failed = computed(() => !!this.report.error());

  /** The shell is open: reads the bell until it is destroyed. Call it in the constructor. */
  watch(): void {
    this.report.attach();
    void this.report.load();
    const timer = setInterval(() => void this.report.reload(), NOTIFICATIONS_POLL_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      this.report.detach();
      this.report.clear();
    });
  }
}
