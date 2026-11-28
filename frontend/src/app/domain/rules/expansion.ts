import { EntityId } from '../models';

/**
 * The expanded nodes of a tree after its data changed: what was open stays open, minus the nodes that no longer exist.
 * Returns the same set when nothing was removed, so signals holding it do not notify for nothing.
 */
export function retainExpanded(previous: ReadonlySet<EntityId>, exists: (id: EntityId) => boolean): ReadonlySet<EntityId> {
  const kept = [...previous].filter(exists);
  return kept.length === previous.size ? previous : new Set(kept);
}

/**
 * Next value of an expansion state tied to a tree's root: a new root (another project or component) starts from the default,
 * the same root keeps what the user opened.
 */
export function nextExpanded<TRoot>(
  root: TRoot,
  previous: { readonly root: TRoot; readonly expanded: ReadonlySet<EntityId> } | undefined,
  exists: (id: EntityId) => boolean,
  defaults: () => ReadonlySet<EntityId>,
): ReadonlySet<EntityId> {
  return previous && previous.root === root ? retainExpanded(previous.expanded, exists) : defaults();
}
