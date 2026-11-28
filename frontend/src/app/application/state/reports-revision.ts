import { Injectable, signal } from '@angular/core';

/**
 * A counter that goes up whenever something the server's reports (hierarchy, Gantt, make pool) are built from changed:
 * by a live event from another person, or by a change saved from this screen.
 */
@Injectable({ providedIn: 'root' })
export class ReportsRevision {
  private readonly counter = signal(0);
  readonly value = this.counter.asReadonly();

  bump(): void {
    this.counter.update((n) => n + 1);
  }
}
