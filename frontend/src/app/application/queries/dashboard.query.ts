import { computed, DestroyRef, effect, inject, Injectable, untracked } from '@angular/core';
import { ProjectCardPage } from '@domain/ports/project-cards';
import { diffDays, PURCHASE_STAGES, todayIso } from '@domain/rules';
import { AuthorizationService } from '../auth/authorization.service';
import { Report } from '../state/inventory-reports.store';
import { OverviewStore } from '../state/overview.store';
import { ProjectStore } from '../state/project.store';

/** How many project cards the dashboard shows; the projects screen pages through the rest. */
export const DASHBOARD_PROJECTS = 8;

/** The main dashboard: every figure is computed by the server over everything stored. */
@Injectable({ providedIn: 'root' })
export class DashboardQuery {
  private readonly overview = inject(OverviewStore);
  private readonly projects = inject(ProjectStore);
  private readonly auth = inject(AuthorizationService);

  readonly report = this.overview.dashboard;
  readonly cardsReport = new Report<void, ProjectCardPage>(
    () => this.projects.cards({ program: '' }, 1, DASHBOARD_PROJECTS),
    () => undefined,
  );

  /** The screen is open: reads the dashboard now and again when the data changes, until it is destroyed. Call it in the constructor. */
  watch(): void {
    const reports: Report<void, unknown>[] = [this.report as Report<void, unknown>];
    if (this.auth.can('projects.view')) reports.push(this.cardsReport as Report<void, unknown>);
    for (const report of reports) {
      report.attach();
      void report.load();
    }
    let seen = this.report.data();
    effect(() => {
      const data = this.report.data();
      if (seen && data && data !== seen) untracked(() => void this.cardsReport.reload());
      seen = data;
    });
    inject(DestroyRef).onDestroy(() => {
      for (const report of reports) {
        report.detach();
        report.clear(); // the next employee to sign in must not see these figures
      }
    });
  }

  readonly figures = computed(() => this.report.data());

  readonly projectCards = computed(() =>
    (this.cardsReport.data()?.items ?? []).map((project) => ({ project, daysLeft: diffDays(todayIso(), project.dueDate) })),
  );

  readonly purchaseFunnel = computed(() => {
    const counts = this.figures()?.purchases?.stages;
    if (!counts) return null;
    const max = Math.max(1, ...counts);
    const labels = [...PURCHASE_STAGES.map(({ label, icon }) => ({ label, icon })), { label: 'مكتمل ومستلم', icon: 'check-circle' }];
    return labels.map((stage, i) => ({ ...stage, count: counts[i] ?? 0, ratio: (counts[i] ?? 0) / max }));
  });
}
