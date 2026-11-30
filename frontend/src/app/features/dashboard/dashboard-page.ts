import { ChangeDetectionStrategy, Component, effect, inject, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DashboardQuery } from '@application/queries/dashboard.query';
import { BomStore } from '@application/state/bom.store';
import { SessionStore } from '@application/state/session.store';
import { CanDirective } from '@core/auth/can.directive';
import { PROJECT_STATUS_LABELS } from '@domain/models';
import { ArDatePipe, MoneyPipe } from '@shared/pipes/format.pipes';
import { Icon } from '@shared/ui/icon/icon';
import { Logo } from '@shared/ui/logo/logo';
import { ProductVisual } from '@shared/ui/product-visual/product-visual';
import { ProgressBar, ProgressRing } from '@shared/ui/progress/progress';
import { StatCard } from '@shared/ui/stat-card/stat-card';

@Component({
  selector: 'app-dashboard-page',
  imports: [RouterLink, CanDirective, StatCard, Icon, Logo, ProgressRing, ProgressBar, ProductVisual, MoneyPipe, ArDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.scss',
})
export class DashboardPage {
  protected readonly dashboard = inject(DashboardQuery);
  protected readonly bom = inject(BomStore);
  protected readonly session = inject(SessionStore);
  protected readonly statusLabels = PROJECT_STATUS_LABELS;

  constructor() {
    this.dashboard.watch();
    // The shown projects' top components are read when not held, for their pictures.
    effect(() => {
      const shown = this.dashboard.projectCards();
      untracked(() => shown.filter((card) => card.project.rootImageId).forEach((card) => void this.bom.ensure(card.project.rootNodeId)));
    });
  }
}
