import { BomNode, Project, RoutingOperation, WorkTask } from '@domain/models';
import { stageDefinition } from '@domain/rules';

/** Shown for a task that belongs to no project. */
export const STANDALONE_CONTEXT = 'مهمة مستقلة — غير تابعة لمشروع';

/**
 * Display title of a task. A purchase stage and a custom task need nothing else; an operation task takes its name from the routing
 * and, for a role that cannot read the routing, from the title the server already built.
 */
export function taskTitle(task: WorkTask, operation: RoutingOperation | undefined): string {
  if (task.kind === 'operation' && operation) return `${operation.sequence} — ${operation.name}`;
  if (task.kind === 'purchase') {
    const stage = task.purchaseStage ? stageDefinition(task.purchaseStage).label : 'متابعة الشراء';
    return `شراء — ${stage}`;
  }
  return task.title || 'مهمة';
}

/**
 * Context line: component and project. The loaded records come first; the names the server sent with the task stand in
 * when the signed-in role cannot read projects or the product tree.
 */
export function taskContext(task: WorkTask, node: BomNode | undefined, project: Project | undefined): string {
  const nodeName = node?.name ?? task.nodeName;
  const projectCode = project?.code ?? task.projectCode;
  if (nodeName) return `${nodeName}${projectCode ? ' · ' + projectCode : ''}`;
  if (projectCode) return projectCode;
  return task.context || STANDALONE_CONTEXT;
}

/** A person's or department's name: the loaded record's, else the one the server sent with the task. */
export function taskName(loaded: { readonly name: string } | undefined, sent: string | undefined): string | undefined {
  return loaded?.name ?? (sent || undefined);
}
