import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthorizationService } from '@application/auth/authorization.service';
import { BomStore } from '@application/state/bom.store';
import { PagedQuery } from '@application/state/paged-query';
import { ProductionReportsStore } from '@application/state/production-reports.store';
import { PurchaseStore } from '@application/state/purchase.store';
import { ProjectStore } from '@application/state/project.store';
import { ProgramStore } from '@application/state/program.store';
import { HierarchyChart } from '../hierarchy/hierarchy-chart';
import { ProjectSetupUseCase } from '@application/use-cases/project-setup.use-case';
import { CanDirective } from '@core/auth/can.directive';
import { ToastService } from '@core/feedback/toast.service';
import { Discipline, DISCIPLINES, DISCIPLINE_KEYS, EntityId, PROJECT_STATUS_LABELS, ProjectKind } from '@domain/models';
import { ProjectCard, ProjectCardCounts, ProjectCardFilter } from '@domain/ports/project-cards';
import { addDays, todayIso } from '@domain/rules';
import { ArDatePipe, MoneyPipe } from '@shared/pipes/format.pipes';
import { Icon } from '@shared/ui/icon/icon';
import { readImageAsDataUrl } from '@shared/ui/image-picker/read-image';
import { Modal } from '@shared/ui/modal/modal';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { Pager } from '@shared/ui/pager/pager';
import { ProductVisual } from '@shared/ui/product-visual/product-visual';
import { ProgressBar } from '@shared/ui/progress/progress';
import { FormDraft } from '@shared/ui/form-draft/form-draft';

@Component({
  selector: 'app-project-list-page',
  imports: [ReactiveFormsModule, FormDraft, RouterLink, CanDirective, PageHeader, Icon, Modal, ProductVisual, ProgressBar, HierarchyChart, MoneyPipe, ArDatePipe, Pager],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-list-page.html',
  styleUrl: './project-list-page.scss',
})
export class ProjectListPage {
  private readonly projects = inject(ProjectStore);
  private readonly bom = inject(BomStore);
  private readonly reports = inject(ProductionReportsStore);
  private readonly purchases = inject(PurchaseStore);
  private readonly setup = inject(ProjectSetupUseCase);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly programs = inject(ProgramStore);

  /** Part 19: `/projects` lists templates, `/production-projects` (route data `kind`) the production copies. */
  protected readonly kind: ProjectKind = inject(ActivatedRoute).snapshot.data['kind'] === 'production' ? 'production' : 'template';
  protected readonly production = this.kind === 'production';

  private readonly auth = inject(AuthorizationService);
  protected readonly canManage = computed(() => this.auth.can('projects.manage'));
  protected readonly statusLabels = PROJECT_STATUS_LABELS;
  protected readonly disciplines = DISCIPLINE_KEYS.map((key) => ({ key, label: DISCIPLINES[key].label }));
  protected readonly creating = signal(false);
  protected readonly image = signal<string | null>(null);
  protected readonly imageName = signal('');

  protected readonly view = signal<'cards' | 'hierarchy'>('cards');
  protected readonly programOpen = signal(false);
  protected readonly companyOpen = signal(false);
  protected readonly programDraft = signal({ code: '', name: '', description: '' });
  protected readonly companyDraft = signal({ code: '', name: '' });

  /** Counted by the server over every project. */
  protected readonly counts = signal<ProjectCardCounts | undefined>(undefined);
  protected readonly programCounts = computed(() => {
    const counts = this.counts();
    return new Map<string, number>([
      ...(counts?.programs.map((p) => [p.programId, p.projects] as const) ?? []),
      ...(counts?.withoutProgram ? [['none', counts.withoutProgram] as const] : []),
    ]);
  });

  /** One page of cards by code. Each card's cost and progress come from the server, which reads its whole tree. */
  protected readonly list = new PagedQuery<ProjectCardFilter, ProjectCard>({ program: '', kind: this.kind }, 12, async (filter, page, size) => {
    const result = await this.projects.cards(filter, page, size);
    this.counts.set(result.counts);
    return result;
  });

  protected readonly cards = computed(() =>
    this.list.items().map((card) => {
      // The held record carries a quantity changed here before the cards are read again.
      const productionQuantity = this.projects.find(card.id)?.productionQuantity ?? card.productionQuantity;
      return {
        project: { ...card, productionQuantity },
        root: this.bom.find(card.rootNodeId),
        progress: card.progress,
        unitCost: card.unitCost,
        totalCost: (card.unitCost ?? 0) * productionQuantity,
        levels: card.levels || 1,
        mainComponents: card.mainComponents,
        program: this.programs.find(card.programId),
        models: card.models,
        units: card.units,
      };
    }),
  );

  constructor() {
    let first = true;
    // Whenever trees, routes or purchases change (here or by someone else) the shown page is read again, at most once a second.
    effect((onCleanup) => {
      this.reports.revision();
      this.purchases.revision();
      const timer = setTimeout(() => untracked(() => void this.list.reload()), first ? 0 : 1000);
      first = false;
      onCleanup(() => clearTimeout(timer));
    });
    // The shown projects and their top components are read when not held: the quantity can be edited and the picture shown.
    effect(() => {
      const shown = this.list.items();
      untracked(() => {
        for (const card of shown) {
          void this.projects.ensure(card.id);
          if (card.rootImageId) void this.bom.ensure(card.rootNodeId);
        }
      });
    });
    inject(DestroyRef).onDestroy(() => this.list.destroy());
  }

  protected readonly form = this.fb.group({
    code: ['', [Validators.required, Validators.pattern(/^[A-Za-z0-9-]+$/)]],
    name: ['', Validators.required],
    customer: ['', Validators.required],
    programId: [''],
    productionQuantity: [1, [Validators.required, Validators.min(1)]],
    dueDate: [addDays(todayIso(), 90), Validators.required],
    discipline: ['mechanical' as Discipline],
    description: [''],
  });

  protected async setQuantity(id: EntityId, value: number): Promise<void> {
    if (await this.projects.ensure(id)) this.projects.setProductionQuantity(id, value);
  }

  protected step(event: Event, id: EntityId, current: number, delta: number): void {
    event.stopPropagation();
    void this.setQuantity(id, current + delta);
  }

  protected async onImage(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.imageName.set(file.name);
    this.image.set(await readImageAsDataUrl(file));
  }

  protected openCreate(): void {
    const program = this.list.filter().program;
    this.form.reset({ programId: program === 'none' ? '' : program });
    this.image.set(null);
    this.imageName.set('');
    this.creating.set(true);
  }

  protected async create(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue();
    const project = await this.setup.create({ ...value, programId: value.programId || null, code: value.code.toUpperCase(), image: this.image() }).catch((error: Error) => {
      this.toast.error('تعذّر إنشاء المشروع', error.message);
      return null;
    });
    if (!project) return;
    this.creating.set(false);
    this.toast.success('تم إنشاء المشروع', `${project.name} — يمكنك الآن بناء شجرة المنتج`);
    void this.router.navigate(['/projects', project.id]);
  }

  protected selectProgram(id: string): void {
    this.list.patch({ program: id });
    this.view.set('cards');
  }

  protected openProgram(): void {
    this.programDraft.set({ code: '', name: '', description: '' });
    this.programOpen.set(true);
  }

  protected patchProgram(changes: Partial<{ code: string; name: string; description: string }>): void {
    this.programDraft.update((draft) => ({ ...draft, ...changes }));
  }

  protected async saveProgram(): Promise<void> {
    const draft = this.programDraft();
    const code = draft.code.trim().toUpperCase();
    if (!code || !draft.name.trim()) {
      this.toast.warning('أدخل رمز البرنامج واسمه');
      return;
    }
    if (this.programs.all().some((p) => p.code.toUpperCase() === code)) {
      this.toast.error('رمز البرنامج مستخدم مسبقاً');
      return;
    }
    const program = await this.programs.create({ code, name: draft.name.trim(), description: draft.description.trim() }).catch((error: Error) => {
      this.toast.error('تعذّر إنشاء البرنامج', error.message);
      return null;
    });
    if (!program) return;
    this.programOpen.set(false);
    this.toast.success('تم إنشاء البرنامج', `${program.code} — ${program.name}`);
  }

  protected openCompany(): void {
    this.companyDraft.set({ ...this.programs.company() });
    this.companyOpen.set(true);
  }

  protected saveCompany(): void {
    const draft = this.companyDraft();
    if (!draft.code.trim()) return;
    this.programs.setCompany({ code: draft.code.trim(), name: draft.name.trim() });
    this.companyOpen.set(false);
  }

  protected setProgram(projectId: EntityId, programId: string): void {
    this.projects.update(projectId, { programId: programId || null });
  }
}
