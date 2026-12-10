import { computed, inject, Injectable } from '@angular/core';
import { EntityId, ProductionCopyDraft, ProductionCopyPreview, ProductionCopyResult, Project } from '@domain/models';
import { ProjectCardFilter, ProjectCardPage } from '@domain/ports/project-cards';
import { ProjectDraft, ProjectRepository } from '@domain/ports/repositories';
import { RemoteEntityStore } from './entity-store';

@Injectable({ providedIn: 'root' })
export class ProjectStore extends RemoteEntityStore<Project, ProjectDraft> {
  protected readonly repository = inject(ProjectRepository);
  protected override readonly feedsReports = true;

  protected override normalize(project: Project): Project {
    return { ...project, programId: project.programId ?? null };
  }

  readonly sorted = computed(() => [...this.all()].sort((a, b) => a.code.localeCompare(b.code)));

  /** One page of cards with the figures the server computes from each product tree. */
  cards(filter: ProjectCardFilter, page: number, pageSize: number): Promise<ProjectCardPage> {
    return (this.repository as ProjectRepository).cards(filter, page, pageSize);
  }

  /** Part 19: what sending the template to production would copy, and which codes are taken. Saves nothing. */
  previewProductionCopy(templateId: EntityId, code: string): Promise<ProductionCopyPreview> {
    return (this.repository as ProjectRepository).previewProductionCopy(templateId, code);
  }

  /** Part 19: copies a template into a new production project and brings the copy in, so its page can open at once. */
  async createProductionCopy(templateId: EntityId, draft: ProductionCopyDraft): Promise<ProductionCopyResult> {
    const result = await (this.repository as ProjectRepository).createProductionCopy(templateId, draft);
    await this.ensure(result.id);
    return result;
  }

  /** The server also creates the project's level 0 node; its id comes back as `rootNodeId`. */
  create(draft: ProjectDraft): Promise<Project> {
    return this.add(draft);
  }

  update(id: EntityId, changes: Partial<Omit<Project, 'id' | 'version'>>): void {
    this.edit(id, changes);
  }

  setProductionQuantity(id: EntityId, quantity: number): void {
    this.edit(id, { productionQuantity: Math.max(1, Math.round(quantity) || 1) });
  }

  /** False when the server refuses (for example a project already in production). */
  remove(id: EntityId): Promise<boolean> {
    return this.drop((project) => project.id === id);
  }
}
