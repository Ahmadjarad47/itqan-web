import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ProjectStore } from '@application/state/project.store';
import { CanDirective } from '@core/auth/can.directive';
import { ConfirmService } from '@core/feedback/confirm.service';
import { ToastService } from '@core/feedback/toast.service';
import {
  canBeAffected,
  canInfluence,
  CRITERION_LABELS,
  EntityId,
  InfluenceRole,
  NodeImpact,
  NodeVersion,
  ProjectItem,
  ROLE_LABELS,
  Variability,
  VariabilityCriterion,
  VARIABILITY_LABELS,
} from '@domain/models';
import { ConfigurationGateway } from '@domain/ports/configuration.gateway';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { Pager } from '@shared/ui/pager/pager';

type Filter = 'all' | 'fixed' | 'variable' | 'influencer' | 'affected' | 'both' | 'unclassified';

/**
 * Spec 13: the project's components as a flat table with their classification (fixed or variable, influencer or affected), the versions of
 * the variable ones, and the relations between them with the compatibility matrix. The matrix is compulsory: the server refuses a version,
 * a relation or a matrix that leaves a version without a partner (C6 to C8), and says which.
 */
@Component({
  selector: 'app-project-items-page',
  imports: [RouterLink, CanDirective, PageHeader, Icon, Modal, EmptyState, Pager],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-items-page.html',
})
export class ProjectItemsPage {
  private readonly gateway = inject(ConfigurationGateway);
  private readonly toast = inject(ToastService);
  private readonly projects = inject(ProjectStore);
  private readonly confirm = inject(ConfirmService);
  protected readonly projectId: EntityId = inject(ActivatedRoute).snapshot.paramMap.get('projectId') ?? '';

  /** Part 19 (T9): contracts are signed on production copies only. */
  protected readonly project = computed(() => this.projects.find(this.projectId));
  protected readonly variabilityLabels = VARIABILITY_LABELS;
  protected readonly roleLabels = ROLE_LABELS;
  protected readonly criterionLabels = CRITERION_LABELS;
  protected readonly criteria = Object.keys(CRITERION_LABELS) as VariabilityCriterion[];
  protected readonly filters: readonly { key: Filter; label: string }[] = [
    { key: 'all', label: 'الكل' },
    { key: 'variable', label: 'متغير' },
    { key: 'fixed', label: 'ثابت' },
    { key: 'influencer', label: 'مؤثر' },
    { key: 'affected', label: 'متأثر' },
    { key: 'both', label: 'مؤثر ومتأثر' },
    { key: 'unclassified', label: 'غير مصنّف' },
  ];

  protected readonly items = signal<readonly ProjectItem[]>([]);
  protected readonly impacts = signal<readonly NodeImpact[]>([]);
  protected readonly loading = signal(true);
  protected readonly filter = signal<Filter>('all');
  protected readonly search = signal('');

  protected readonly rows = computed(() => {
    const filter = this.filter();
    const term = this.search().trim().toLowerCase();
    return this.items().filter((item) => {
      // "influencer" and "affected" also list the components that are both, since they act on that side too.
      const matches =
        filter === 'all' ||
        (filter === 'unclassified'
          ? item.variability === null && item.influenceRole === null
          : filter === 'influencer'
            ? canInfluence(item.influenceRole)
            : filter === 'affected'
              ? canBeAffected(item.influenceRole)
              : item.variability === filter || item.influenceRole === filter);
      return matches && (!term || item.code.toLowerCase().includes(term) || item.name.toLowerCase().includes(term));
    });
  });

  // The whole list comes at once, so it is paged here; a new filter or search goes back to the first page.
  protected readonly itemPageSize = 20;
  protected readonly wantedItemPage = linkedSignal({ source: () => `${this.filter()}|${this.search()}`, computation: () => 1 });
  protected readonly itemPage = computed(() => Math.min(this.wantedItemPage(), Math.max(1, Math.ceil(this.rows().length / this.itemPageSize))));
  protected readonly rowsShown = computed(() => this.rows().slice((this.itemPage() - 1) * this.itemPageSize, this.itemPage() * this.itemPageSize));

  protected readonly impactPageSize = 10;
  protected readonly wantedImpactPage = signal(1);
  protected readonly impactPage = computed(() => Math.min(this.wantedImpactPage(), Math.max(1, Math.ceil(this.impacts().length / this.impactPageSize))));
  protected readonly impactsShown = computed(() =>
    this.impacts().slice((this.impactPage() - 1) * this.impactPageSize, this.impactPage() * this.impactPageSize),
  );

  // ---------- the component being edited

  protected readonly editing = signal<ProjectItem | null>(null);
  protected readonly editorOpen = signal(false);
  protected readonly variability = signal<Variability | null>(null);
  protected readonly role = signal<InfluenceRole | null>(null);
  protected readonly chosenCriteria = signal<ReadonlySet<VariabilityCriterion>>(new Set());
  protected readonly note = signal('');
  protected readonly versions = signal<readonly NodeVersion[]>([]);
  protected readonly newVersionNote = signal('');
  protected readonly saving = signal(false);
  /** Versions of the components related to the one being edited, by component: what a new version can be compatible with. */
  protected readonly relatedVersions = signal<ReadonlyMap<EntityId, readonly NodeVersion[]>>(new Map());
  /** The versions picked for a new version (or for `v1` of a component that becomes variable): component to chosen version ids. */
  protected readonly compatibility = signal<ReadonlyMap<EntityId, ReadonlySet<EntityId>>>(new Map());

  /** The components related to the one being edited, that are variable (they need a matrix). */
  protected readonly relatedNodes = computed(() => {
    const editing = this.editing();
    if (!editing) return [];
    const result = new Map<EntityId, string>();
    for (const impact of this.impacts()) {
      const other = impact.influencer.id === editing.nodeId ? impact.affected : impact.affected.id === editing.nodeId ? impact.influencer : null;
      if (other && this.items().find((i) => i.nodeId === other.id)?.variability === 'variable') result.set(other.id, `${other.code} — ${other.name}`);
    }
    return [...result].map(([id, label]) => ({ id, label }));
  });

  /** A matrix is asked for when a new version, or `v1` of a component turned variable, has variable relations. */
  protected readonly needsCompatibility = computed(() => this.relatedNodes().length > 0 && (this.variability() === 'variable'));

  // ---------- relations

  protected readonly relationOpen = signal(false);
  // A component that is both shows on each side; the one already picked on the other side is left out (a relation needs two components).
  protected readonly influencers = computed(() => this.items().filter((i) => canInfluence(i.influenceRole) && i.nodeId !== this.newAffected()));
  protected readonly affecteds = computed(() => this.items().filter((i) => canBeAffected(i.influenceRole) && i.nodeId !== this.newInfluencer()));
  protected readonly newInfluencer = signal<EntityId>('');
  protected readonly newAffected = signal<EntityId>('');
  protected readonly newDescription = signal('');
  protected readonly matrixImpact = signal<NodeImpact | null>(null);
  protected readonly matrixOpen = signal(false);
  protected readonly matrixCells = signal<ReadonlySet<string>>(new Set());
  protected readonly matrixInfluencerVersions = signal<readonly NodeVersion[]>([]);
  protected readonly matrixAffectedVersions = signal<readonly NodeVersion[]>([]);
  /** True while the matrix dialog is for a relation that is not saved yet. */
  protected readonly matrixForNew = signal(false);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    try {
      const [items, impacts] = await Promise.all([this.gateway.items(this.projectId), this.gateway.impacts(this.projectId)]);
      this.items.set(items);
      this.impacts.set(impacts);
    } catch (error) {
      this.toast.error('تعذّر تحميل العناصر', error instanceof Error ? error.message : undefined);
    } finally {
      this.loading.set(false);
    }
  }

  // ---------- classification

  protected async openEditor(item: ProjectItem): Promise<void> {
    this.editing.set(item);
    this.variability.set(item.variability);
    this.role.set(item.influenceRole);
    this.chosenCriteria.set(new Set(item.criteria));
    this.note.set('');
    this.compatibility.set(new Map());
    this.versions.set([]);
    this.editorOpen.set(true);
    await this.loadVersions(item);
  }

  private async loadVersions(item: ProjectItem): Promise<void> {
    if (item.variability === 'variable') this.versions.set(await this.gateway.versions(item.nodeId));
    const related = new Map<EntityId, readonly NodeVersion[]>();
    for (const other of this.relatedNodes()) related.set(other.id, (await this.gateway.versions(other.id)).filter((v) => !v.retired));
    this.relatedVersions.set(related);
  }

  protected toggleCriterion(criterion: VariabilityCriterion, on: boolean): void {
    this.chosenCriteria.update((set) => {
      const next = new Set(set);
      if (on) next.add(criterion);
      else next.delete(criterion);
      return next;
    });
  }

  protected toggleCompatible(nodeId: EntityId, versionId: EntityId, on: boolean): void {
    this.compatibility.update((map) => {
      const next = new Map(map);
      const chosen = new Set(next.get(nodeId) ?? []);
      if (on) chosen.add(versionId);
      else chosen.delete(versionId);
      next.set(nodeId, chosen);
      return next;
    });
  }

  protected isCompatible(nodeId: EntityId, versionId: EntityId): boolean {
    return this.compatibility().get(nodeId)?.has(versionId) ?? false;
  }

  private compatibilityPayload() {
    return [...this.compatibility()].map(([nodeId, ids]) => ({ nodeId, versionIds: [...ids] }));
  }

  protected async saveClassification(): Promise<void> {
    const item = this.editing();
    if (!item || this.saving()) return;
    this.saving.set(true);
    try {
      const becomesVariable = this.variability() === 'variable' && item.variability !== 'variable';
      await this.gateway.classify(item.nodeId, item.version, {
        variability: this.variability(),
        criteria: [...this.chosenCriteria()],
        note: this.note(),
        influenceRole: this.role(),
        compatibility: becomesVariable ? this.compatibilityPayload() : undefined,
      });
      this.toast.success('حُفظ التصنيف', becomesVariable ? 'انضاف الإصدار الأول v1 تلقائياً' : undefined);
      await this.load();
      const fresh = this.items().find((i) => i.nodeId === item.nodeId);
      if (fresh) await this.openEditor(fresh);
    } catch (error) {
      // The server says why: versions in use, relations that lock the role, a matrix that does not cover every version.
      this.toast.error('تعذّر حفظ التصنيف', error instanceof Error ? error.message : undefined);
    } finally {
      this.saving.set(false);
    }
  }

  // ---------- versions

  protected async addVersion(): Promise<void> {
    const item = this.editing();
    if (!item || this.saving()) return;
    this.saving.set(true);
    try {
      await this.gateway.addVersion(item.nodeId, this.newVersionNote(), null, this.compatibilityPayload());
      this.newVersionNote.set('');
      this.compatibility.set(new Map());
      this.toast.success('أُضيف الإصدار');
      await this.load();
      this.versions.set(await this.gateway.versions(item.nodeId));
    } catch (error) {
      this.toast.error('تعذّرت إضافة الإصدار', error instanceof Error ? error.message : undefined);
    } finally {
      this.saving.set(false);
    }
  }

  protected async toggleRetired(version: NodeVersion): Promise<void> {
    await this.changeVersion(() => this.gateway.updateVersion(version, version.description, version.materialId, !version.retired), 'تعذّر تغيير حالة الإصدار');
  }

  protected async removeVersion(version: NodeVersion): Promise<void> {
    const accepted = await this.confirm.ask({
      title: 'حذف الإصدار',
      message: `سيُحذف ${version.code} مع توافقه. الإصدار المستعمل في تهيئة إنتاج لا يُحذف.`,
      confirmLabel: 'حذف',
    });
    if (accepted) await this.changeVersion(() => this.gateway.removeVersion(version), 'تعذّر حذف الإصدار');
  }

  private async changeVersion(change: () => Promise<unknown>, failure: string): Promise<void> {
    const item = this.editing();
    if (!item) return;
    try {
      await change();
      await this.load();
      this.versions.set(await this.gateway.versions(item.nodeId));
    } catch (error) {
      this.toast.error(failure, error instanceof Error ? error.message : undefined);
    }
  }

  // ---------- relations and the matrix

  protected openRelation(): void {
    this.newInfluencer.set('');
    this.newAffected.set('');
    this.newDescription.set('');
    this.matrixCells.set(new Set());
    this.relationOpen.set(true);
  }

  private bothVariable(influencerId: EntityId, affectedId: EntityId): boolean {
    const influencer = this.items().find((i) => i.nodeId === influencerId);
    const affected = this.items().find((i) => i.nodeId === affectedId);
    return influencer?.variability === 'variable' && affected?.variability === 'variable';
  }

  protected readonly newRelationNeedsMatrix = computed(() => this.bothVariable(this.newInfluencer(), this.newAffected()));

  /** The matrix dialog for the relation being made, once both ends are chosen. */
  protected async openMatrixForNew(): Promise<void> {
    this.matrixImpact.set(null);
    this.matrixForNew.set(true);
    this.matrixInfluencerVersions.set((await this.gateway.versions(this.newInfluencer())).filter((v) => !v.retired));
    this.matrixAffectedVersions.set((await this.gateway.versions(this.newAffected())).filter((v) => !v.retired));
    this.matrixOpen.set(true);
  }

  protected async openMatrix(impact: NodeImpact): Promise<void> {
    this.matrixImpact.set(impact);
    this.matrixForNew.set(false);
    this.matrixCells.set(new Set(impact.pairs.map((p) => `${p.influencerVersionId}|${p.affectedVersionId}`)));
    this.matrixInfluencerVersions.set((await this.gateway.versions(impact.influencer.id)).filter((v) => !v.retired));
    this.matrixAffectedVersions.set((await this.gateway.versions(impact.affected.id)).filter((v) => !v.retired));
    this.matrixOpen.set(true);
  }

  protected cell(influencerVersionId: EntityId, affectedVersionId: EntityId): boolean {
    return this.matrixCells().has(`${influencerVersionId}|${affectedVersionId}`);
  }

  protected toggleCell(influencerVersionId: EntityId, affectedVersionId: EntityId, on: boolean): void {
    const key = `${influencerVersionId}|${affectedVersionId}`;
    this.matrixCells.update((set) => {
      const next = new Set(set);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  private cellsAsPairs() {
    return [...this.matrixCells()].map((key) => {
      const [influencerVersionId, affectedVersionId] = key.split('|');
      return { influencerVersionId, affectedVersionId };
    });
  }

  protected async saveMatrix(): Promise<void> {
    const impact = this.matrixImpact();
    this.saving.set(true);
    try {
      if (impact) await this.gateway.setCompatibility(impact, this.cellsAsPairs());
      else {
        await this.gateway.addImpact(this.projectId, this.newInfluencer(), this.newAffected(), this.newDescription(), this.cellsAsPairs());
        this.relationOpen.set(false);
      }
      this.matrixOpen.set(false);
      this.toast.success('حُفظت المواءمة');
      await this.load();
    } catch (error) {
      this.toast.error('تعذّر حفظ المواءمة', error instanceof Error ? error.message : undefined);
    } finally {
      this.saving.set(false);
    }
  }

  protected async createRelation(): Promise<void> {
    if (!this.newInfluencer() || !this.newAffected() || !this.newDescription().trim()) {
      this.toast.warning('أكمل العلاقة', 'اختر المؤثر والمتأثر واكتب وصف التأثير');
      return;
    }

    if (this.newRelationNeedsMatrix()) {
      await this.openMatrixForNew();
      return;
    }

    this.saving.set(true);
    try {
      await this.gateway.addImpact(this.projectId, this.newInfluencer(), this.newAffected(), this.newDescription(), []);
      this.relationOpen.set(false);
      this.toast.success('أُضيفت العلاقة');
      await this.load();
    } catch (error) {
      this.toast.error('تعذّرت إضافة العلاقة', error instanceof Error ? error.message : undefined);
    } finally {
      this.saving.set(false);
    }
  }

  protected async removeImpact(impact: NodeImpact): Promise<void> {
    const accepted = await this.confirm.ask({
      title: 'حذف علاقة التأثير',
      message: `ستُحذف العلاقة بين ${impact.influencer.code} و${impact.affected.code} مع مصفوفتها. تبقى الإصدارات كما هي.`,
      confirmLabel: 'حذف',
    });
    if (!accepted) return;
    try {
      await this.gateway.removeImpact(impact);
      await this.load();
    } catch (error) {
      this.toast.error('تعذّر حذف العلاقة', error instanceof Error ? error.message : undefined);
    }
  }
}
