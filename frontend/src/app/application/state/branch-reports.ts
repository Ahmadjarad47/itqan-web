import { computed, inject, Injectable, signal } from '@angular/core';
import { ToastService } from '@core/feedback/toast.service';
import { EntityId } from '@domain/models';
import { BranchReportGateway } from '@domain/ports/branch-report.gateway';

/** Downloads the Excel progress report of a tree branch, and tells the screens which ones are still being built. */
@Injectable({ providedIn: 'root' })
export class BranchReports {
  private readonly gateway = inject(BranchReportGateway);
  private readonly toast = inject(ToastService);
  private readonly pending = signal<ReadonlySet<EntityId>>(new Set());

  readonly busy = computed(() => this.pending());

  async download(nodeId: EntityId): Promise<void> {
    if (this.pending().has(nodeId)) {
      return;
    }
    this.pending.update((set) => new Set(set).add(nodeId));
    try {
      const file = await this.gateway.download(nodeId);
      const url = URL.createObjectURL(file.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (error) {
      this.toast.error('تعذّر تنزيل تقرير الفرع', error instanceof Error ? error.message : undefined);
    } finally {
      this.pending.update((set) => {
        const next = new Set(set);
        next.delete(nodeId);
        return next;
      });
    }
  }
}
