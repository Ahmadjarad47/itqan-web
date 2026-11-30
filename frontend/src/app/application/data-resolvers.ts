import { inject } from '@angular/core';
import { ResolveFn } from '@angular/router';
import { ApplicationState, DataKey } from './bootstrap';
import { BomStore } from './state/bom.store';

/** The route opens once the lists its screen reads are loaded (the shell shows its loader meanwhile). */
export function needs(...keys: readonly DataKey[]): ResolveFn<boolean> {
  return async () => {
    await inject(ApplicationState).ensure(keys);
    return true;
  };
}

/** The product tree of the route's `:projectId`. A tree that cannot be read leaves the screen to say it found nothing. */
export const projectTree: ResolveFn<boolean> = async (route) => {
  const bom = inject(BomStore);
  const projectId = route.paramMap.get('projectId');
  if (projectId) await bom.loadProject(projectId).catch(() => undefined);
  return true;
};

/** The product tree around the route's `:nodeId`. */
export const componentTree: ResolveFn<boolean> = async (route) => {
  const bom = inject(BomStore);
  const node = await bom.ensure(route.paramMap.get('nodeId'));
  if (node) await bom.loadProject(node.projectId).catch(() => undefined);
  return true;
};
