import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastService } from '@core/feedback/toast.service';
import { ConfigurationPreview, ConfigurationSelection, EntityId, ResolvedComponent, ROLE_LABELS } from '@domain/models';
import { ConfigurationGateway } from '@domain/ports/configuration.gateway';
import { todayIso } from '@domain/rules';
import { NumPipe, ArCountPipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { PageHeader } from '@shared/ui/page-header/page-header';

/**
 * Spec 13, the contract wizard: choose the versions of the influencing components, review what the system picked for the affected ones
 * (and the clashes), then the quantity and the contract. Signing makes the order and holds the materials. A shortage warns but never
 * stops it (C20).
 */
@Component({
  selector: 'app-contract-page',
  imports: [ArCountPipe, RouterLink, PageHeader, Icon, EmptyState, NumPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './contract-page.html',
})
export class ContractPage {
  private readonly gateway = inject(ConfigurationGateway);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  protected readonly projectId: EntityId = inject(ActivatedRoute).snapshot.paramMap.get('projectId') ?? '';
  protected readonly roleLabels = ROLE_LABELS;

  /** The versions the user picked, by component. The system's own picks are never sent: the server works them out again. */
  private readonly picks = signal<ReadonlyMap<EntityId, EntityId>>(new Map());
  protected readonly preview = signal<ConfigurationPreview | null>(null);
  protected readonly quantity = signal(1);
  protected readonly modelName = signal('');
  protected readonly contractRef = signal('');
  protected readonly contractDate = signal(todayIso());
  protected readonly loading = signal(true);
  protected readonly signing = signal(false);

  protected readonly components = computed(() => this.preview()?.components ?? []);
  protected readonly shortageCount = computed(() => (this.preview()?.requirements ?? []).filter((r) => r.missing > 0).length);
  protected readonly canSign = computed(
    () => !!this.preview()?.complete && this.contractRef().trim().length > 0 && this.quantity() >= 1 && this.quantity() <= 50 && !this.signing(),
  );

  constructor() {
    void this.refresh();
  }

  private selections(): ConfigurationSelection[] {
    return [...this.picks()].map(([nodeId, versionId]) => ({ nodeId, versionId }));
  }

  protected async refresh(): Promise<void> {
    this.loading.set(true);
    try {
      const preview = await this.gateway.resolve(this.projectId, this.selections(), this.quantity());
      // A pick that no longer fits (its influencer changed) is dropped, so the user chooses again.
      const stale = preview.components.filter((c) => c.status === 'invalid' || c.status === 'waiting').map((c) => c.nodeId);
      if (stale.some((id) => this.picks().has(id))) {
        this.picks.update((map) => new Map([...map].filter(([id]) => !stale.includes(id))));
        return this.refresh();
      }

      this.preview.set(preview);
    } catch (error) {
      this.toast.error('تعذّرت معاينة التهيئة', error instanceof Error ? error.message : undefined);
    } finally {
      this.loading.set(false);
    }
  }

  protected async pick(component: ResolvedComponent, versionId: string): Promise<void> {
    this.picks.update((map) => {
      const next = new Map(map);
      if (versionId) next.set(component.nodeId, versionId);
      else next.delete(component.nodeId);
      return next;
    });
    await this.refresh();
  }

  protected async setQuantity(value: string): Promise<void> {
    const quantity = Math.floor(Number(value));
    if (!(quantity >= 1 && quantity <= 50)) return;
    this.quantity.set(quantity);
    await this.refresh();
  }

  protected statusLabel(component: ResolvedComponent): string {
    switch (component.status) {
      case 'selected':
        return component.automatic ? 'اختار النظام (الوحيد المتوافق)' : 'مختار';
      case 'choose':
        return 'اختر واحداً';
      case 'conflict':
        return 'تعارض: لا يوجد إصدار متوافق';
      case 'waiting':
        return 'بانتظار اختيار المؤثر';
      default:
        return 'الاختيار غير متوافق';
    }
  }

  protected async sign(): Promise<void> {
    if (!this.canSign()) return;
    this.signing.set(true);
    try {
      // The user's picks plus what the system chose, so what was reviewed is what is signed.
      const chosen = (this.preview()?.components ?? []).filter((c) => c.selectedVersionId).map((c) => ({ nodeId: c.nodeId, versionId: c.selectedVersionId! }));
      const order = await this.gateway.signContract(this.projectId, {
        selections: chosen,
        quantity: this.quantity(),
        name: this.modelName().trim(),
        contractRef: this.contractRef().trim(),
        contractDate: this.contractDate(),
      });
      this.toast.success(`أمر الإنتاج ${order.number}`, order.shortages.length ? 'في نقص بالمواد المحجوزة، راجع الأمر' : 'انحجزت المواد');
      await this.router.navigate(['/configuration/orders', order.id]);
    } catch (error) {
      this.toast.error('تعذّر توقيع العقد', error instanceof Error ? error.message : undefined);
    } finally {
      this.signing.set(false);
    }
  }
}
