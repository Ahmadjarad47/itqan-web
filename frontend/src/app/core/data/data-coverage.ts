import { computed, Injectable, signal } from '@angular/core';

export interface DataGap {
  readonly resource: string;
  readonly loaded: number;
  readonly total: number;
}

/**
 * Which lists the app holds only partly, because they are too long to load whole. A number computed from such a list is
 * wrong, so screens must hide it (`isPartial`) and the shell says what is missing (`gaps`).
 */
@Injectable({ providedIn: 'root' })
export class DataCoverage {
  private readonly missing = signal<ReadonlyMap<string, DataGap>>(new Map());

  readonly gaps = computed(() => [...this.missing().values()]);
  readonly partial = computed(() => this.missing().size > 0);

  /** True when any of the lists is held only partly. */
  isPartial(...resources: readonly string[]): boolean {
    return resources.some((resource) => this.missing().has(resource));
  }

  /** Records the result of loading a list; a load that got everything clears an earlier gap. */
  report(resource: string, loaded: number, total: number): void {
    this.missing.update((current) => {
      if (loaded >= total && !current.has(resource)) return current;
      const next = new Map(current);
      if (loaded >= total) next.delete(resource);
      else next.set(resource, { resource, loaded, total });
      return next;
    });
  }

  clear(): void {
    this.missing.set(new Map());
  }
}
