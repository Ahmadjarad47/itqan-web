import { computed, inject, Injectable } from '@angular/core';
import { EntityId, Project } from '@domain/models';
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
