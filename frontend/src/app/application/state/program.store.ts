import { computed, inject, Injectable, signal } from '@angular/core';
import { CompanyProfile, EntityId, Program, ProjectModel, SerialUnitStatus } from '@domain/models';
import { CompanyRepository, ProgramRepository, ProjectModelDraft, ProjectModelRepository } from '@domain/ports/repositories';
import { RemoteEntityStore } from './entity-store';

type ProgramDraft = Pick<Program, 'code' | 'name' | 'description'>;

/** Programs (top level under the company) that group related projects. */
@Injectable({ providedIn: 'root' })
export class ProgramStore extends RemoteEntityStore<Program, ProgramDraft> {
  protected readonly repository = inject(ProgramRepository);
  protected override readonly feedsReports = true;
  private readonly companyRepository = inject(CompanyRepository);
  private companyVersion = 0;

  /** Root of the hierarchy chart. */
  readonly company = signal<CompanyProfile>({ code: '', name: '' });
  readonly sorted = computed(() => [...this.all()].sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true })));

  override async load(): Promise<void> {
    await super.load();
    const company = await this.companyRepository.get();
    this.companyVersion = company.version;
    this.company.set({ code: company.code, name: company.name });
  }

  async setCompany(profile: CompanyProfile): Promise<void> {
    const before = this.company();
    this.company.set(profile);
    try {
      const saved = await this.companyRepository.save(profile, this.companyVersion);
      this.companyVersion = saved.version;
      this.company.set({ code: saved.code, name: saved.name });
    } catch (error) {
      this.company.set(before);
      await this.recover(error);
    }
  }

  create(data: ProgramDraft): Promise<Program> {
    return this.add(data);
  }

  update(id: EntityId, changes: Partial<ProgramDraft>): void {
    this.edit(id, changes);
  }

  remove(id: EntityId): Promise<boolean> {
    return this.drop((program) => program.id === id);
  }
}

/** Models (product variants) of each project and their serial units. */
@Injectable({ providedIn: 'root' })
export class ProjectModelStore extends RemoteEntityStore<ProjectModel, ProjectModelDraft> {
  protected readonly repository = inject(ProjectModelRepository);
  protected override readonly feedsReports = true;

  readonly byProject = computed(() => {
    const map = new Map<EntityId, ProjectModel[]>();
    for (const model of [...this.all()].sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }))) {
      const list = map.get(model.projectId) ?? [];
      list.push(model);
      map.set(model.projectId, list);
    }
    return map;
  });

  /** The projects whose models screens have read. */
  private readonly openedProjects = new Set<EntityId>();

  async loadProject(projectId: EntityId): Promise<void> {
    const models = await (this.repository as ProjectModelRepository).forProject(projectId);
    this.openedProjects.add(projectId);
    this.remember(models);
  }

  /** Models are never read all together: loading again re-reads the opened ones. */
  protected override async fetchAll(): Promise<ProjectModel[]> {
    const repository = this.repository as ProjectModelRepository;
    return (await Promise.all([...this.openedProjects].map((id) => repository.forProject(id)))).flat();
  }

  override reset(): void {
    this.openedProjects.clear();
    super.reset();
  }

  forProject(projectId: EntityId): readonly ProjectModel[] {
    return this.byProject().get(projectId) ?? [];
  }

  /** Suggests the next model code, e.g. AM.101 → AM.102 (the server suggests the same when none is sent). */
  nextCode(projectId: EntityId, projectCode: string): string {
    const count = this.forProject(projectId).length;
    return `${projectCode}.${count + 1}`;
  }

  create(projectId: EntityId, data: Pick<ProjectModel, 'code' | 'name' | 'description'>): Promise<ProjectModel> {
    return this.add({ projectId, code: data.code, name: data.name, description: data.description });
  }

  update(id: EntityId, changes: Partial<Pick<ProjectModel, 'code' | 'name' | 'description'>>): void {
    this.edit(id, changes);
  }

  /** Adds serial units numbered after the highest existing serial (AM.101-1, AM.101-2...). */
  addUnits(id: EntityId, count: number): void {
    const wanted = Math.max(1, Math.min(50, count));
    this.command(id, null, (latest) => this.repository.addUnits(latest, wanted));
  }

  setUnitStatus(id: EntityId, unitId: EntityId, status: SerialUnitStatus): void {
    const unit = this.find(id)?.units.find((u) => u.id === unitId);
    if (!unit) return;
    this.command(
      id,
      (model) => ({ ...model, units: model.units.map((u) => (u.id === unitId ? { ...u, status } : u)) }),
      (latest) => this.repository.updateUnit(latest, unitId, status, latest.units.find((u) => u.id === unitId)?.note ?? ''),
    );
  }

  removeUnit(id: EntityId, unitId: EntityId): void {
    this.command(
      id,
      (model) => ({ ...model, units: model.units.filter((u) => u.id !== unitId) }),
      (latest) => this.repository.removeUnit(latest, unitId),
    );
  }

  remove(id: EntityId): Promise<boolean> {
    return this.drop((model) => model.id === id);
  }

  /** The server deleted the project's models with it: drop them from the screen only. */
  forgetProject(projectId: EntityId): void {
    this.state.update((items) => items.filter((model) => model.projectId !== projectId));
  }
}
