import { inject, Injectable } from '@angular/core';
import { BomNode, Discipline, EntityId, IsoDate, Project } from '@domain/models';
import { BomStore } from '../state/bom.store';
import { ProjectModelStore } from '../state/program.store';
import { ProjectStore } from '../state/project.store';
import { PurchaseStore } from '../state/purchase.store';
import { RoutingStore } from '../state/routing.store';
import { TaskStore } from '../state/task.store';

export interface ProjectDraft {
  readonly code: string;
  readonly name: string;
  readonly customer: string;
  readonly programId: EntityId | null;
  readonly productionQuantity: number;
  readonly dueDate: IsoDate;
  readonly discipline: Discipline;
  readonly description: string;
  readonly image: string | null;
}

@Injectable({ providedIn: 'root' })
export class ProjectSetupUseCase {
  private readonly projects = inject(ProjectStore);
  private readonly bom = inject(BomStore);
  private readonly routing = inject(RoutingStore);
  private readonly tasks = inject(TaskStore);
  private readonly purchases = inject(PurchaseStore);
  private readonly models = inject(ProjectModelStore);

  /** A project is created together with its level 0 node (the end product); the server makes both. */
  async create(draft: ProjectDraft): Promise<Project> {
    const project = await this.projects.create({
      code: draft.code,
      name: draft.name,
      customer: draft.customer,
      programId: draft.programId,
      productionQuantity: Math.max(1, draft.productionQuantity),
      dueDate: draft.dueDate,
    });
    this.bom.createRoot(
      project.id,
      { code: draft.code, name: draft.name, description: draft.description, discipline: draft.discipline, quantity: 1, unit: 'pcs', image: draft.image },
      project.rootNodeId,
    );
    return project;
  }

  /** Deletes a component with its subtree, routings, tasks and unstarted purchases. */
  removeComponent(node: BomNode): void {
    const removed = this.bom.removeSubtree(node.id);
    this.routing.removeForNodes(removed);
    this.tasks.removeForNodes(removed);
    for (const id of removed) {
      const request = this.purchases.byNode().get(id);
      if (!request) continue;
      if (request.stages.some((s) => s.done)) {
        this.purchases.update(request.id, { nodeId: null, projectId: null });
      } else {
        this.purchases.remove(request.id);
      }
    }
  }

  /** False when the server refuses (for example a project already in production). */
  async removeProject(projectId: EntityId): Promise<boolean> {
    const project = this.projects.find(projectId);
    if (!(await this.projects.remove(projectId))) return false;
    const root = this.bom.find(project?.rootNodeId);
    if (root) this.removeComponent(root);
    this.models.forgetProject(projectId);
    return true;
  }
}
