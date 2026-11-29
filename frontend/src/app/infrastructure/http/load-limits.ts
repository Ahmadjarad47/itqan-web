import { DataCoverage } from '@core/data/data-coverage';
import type { PagedDto } from './http-repository';

/**
 * How much of a list the app loads while screens still work on whole lists in memory. A temporary bound: screens that
 * page, search and sort on the server do not need it.
 */
export const MAX_PAGES = 5;
/** Lists other screens read names from are loaded further (3000 records). */
export const MAX_PAGES_FOR: Readonly<Record<string, number>> = { employees: 15, projects: 15 };
/** Projects whose product tree and models are loaded (one request each). */
export const MAX_PROJECTS = 20;
/** Components whose routes are loaded (one request each). */
export const MAX_ROUTED_NODES = 50;

/** Reads pages in order up to `maxPages`, and reports whether that was the whole list. */
export async function readPages<T>(
  coverage: DataCoverage,
  resource: string,
  maxPages: number,
  read: (page: number) => Promise<PagedDto<T>>,
): Promise<T[]> {
  const items: T[] = [];
  for (let number = 1; ; number++) {
    const page = await read(number);
    items.push(...page.items);
    if (!page.hasNextPage || number >= maxPages) {
      coverage.report(resource, items.length, page.hasNextPage ? page.total : items.length);
      return items;
    }
  }
}

/** The first `limit` of the things that need one request each, reporting how many were left out. */
export function firstOf<T>(coverage: DataCoverage, resource: string, all: readonly T[], limit: number, total = all.length): readonly T[] {
  const taken = all.slice(0, limit);
  coverage.report(resource, taken.length, total);
  return taken;
}
