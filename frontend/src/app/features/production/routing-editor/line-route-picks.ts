import { EntityId, LineStation, LineStationPick } from '@domain/models';

/**
 * Part 21: what the dialog sends. Stations in the order on screen, cancelled ones left out; each with its ticked operations in the
 * station's order. A station with nothing ticked is still sent (the server adds one operation named after it, S4).
 */
export function linePicks(
  stations: readonly LineStation[],
  cancelled: ReadonlySet<EntityId>,
  ticked: ReadonlyMap<EntityId, ReadonlySet<EntityId>>,
): LineStationPick[] {
  return stations
    .filter((s) => !cancelled.has(s.id))
    .map((s) => {
      const chosen = ticked.get(s.id) ?? new Set<EntityId>();
      return {
        workstationId: s.id,
        operationIds: s.operations.map((o) => o.id).filter((id): id is EntityId => !!id && chosen.has(id)),
      };
    });
}

/** How many route operations the picks will add: the ticked ones, or one for a station with none ticked (S4). */
export function addedCount(picks: readonly LineStationPick[]): number {
  return picks.reduce((sum, pick) => sum + Math.max(1, pick.operationIds.length), 0);
}

/** Moves the station at `index` one place up (-1) or down (+1); the list is unchanged at the ends. */
export function moveStation<T>(items: readonly T[], index: number, step: -1 | 1): T[] {
  const target = index + step;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return [...items];
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
