import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DataCoverage } from '@core/data/data-coverage';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { NotificationsQuery } from '@application/queries/notifications.query';
import { AuthorizationService } from '@application/auth/authorization.service';
import { SessionStore } from '@application/state/session.store';
import { FeedbackHost } from '@core/feedback/feedback-host';
import { Avatar } from '@shared/ui/avatar/avatar';
import { Icon } from '@shared/ui/icon/icon';
import { Logo } from '@shared/ui/logo/logo';
import { PageSkeleton } from '@shared/ui/skeleton/skeleton';
import { NAVIGATION } from './navigation';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, Logo, Avatar, FeedbackHost, PageSkeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:click)': 'closeMenus()' },
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class Shell {
  protected readonly coverage = inject(DataCoverage);

  /** Screens that already read their pages and figures from the server: nothing on them comes from a partial list. */
  protected serverPaged(): boolean {
    return /^\/(warehouse\/(dashboard|supply|items(\/[^/?]+)?|sites\/[^/?]+)|procurement\/(requests|suppliers)|tasks\/(manage|mine)|projects|dashboard|production\/(pool|workstations))\/?($|\?)/.test(this.router.url);
  }

  protected gapLabel(resource: string): string {
    const labels: Record<string, string> = {
      materials: 'المواد', movements: 'حركات المخزون', purchases: 'طلبات الشراء', tasks: 'المهام', 'tasks-archived': 'المهام المؤرشفة',
      requisitions: 'طلبات الاحتياج', employees: 'الموظفون', projects: 'المشاريع', suppliers: 'الموردون', bom: 'أشجار المشاريع',
      models: 'موديلات المشاريع', operations: 'مسارات المكونات',
    };
    return labels[resource] ?? resource;
  }

  protected readonly session = inject(SessionStore);
  protected readonly notifications = inject(NotificationsQuery);
  protected readonly auth = inject(AuthorizationService);
  private readonly router = inject(Router);

  /** Only the screens the current role is allowed to open. */
  protected readonly navigation = computed(() =>
    NAVIGATION.map((group) => ({ ...group, items: group.items.filter((item) => this.auth.can(item.permission)) })).filter(
      (group) => group.items.length,
    ),
  );
  protected readonly sidebarOpen = signal(false);
  protected readonly menu = signal<'notifications' | 'user' | null>(null);
  /** True while a navigation is still resolving (lazy chunk, guards) after a short grace period. */
  protected readonly loading = signal(false);
  private loadingTimer: ReturnType<typeof setTimeout> | undefined;
  protected readonly today = new Intl.DateTimeFormat('ar-SY-u-nu-latn', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  constructor() {
    this.notifications.watch();
    this.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationStart) {
        clearTimeout(this.loadingTimer);
        // Instant navigations (already-loaded chunks) never flash the loader.
        this.loadingTimer = setTimeout(() => this.loading.set(true), 120);
      } else if (event instanceof NavigationEnd || event instanceof NavigationCancel || event instanceof NavigationError) {
        clearTimeout(this.loadingTimer);
        this.loading.set(false);
      }
    });

    this.router.events.pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.sidebarOpen.set(false);
        this.menu.set(null);
      });
  }

  protected toggleMenu(event: Event, menu: 'notifications' | 'user'): void {
    event.stopPropagation();
    this.menu.update((current) => (current === menu ? null : menu));
  }

  protected closeMenus(): void {
    this.menu.set(null);
  }

  protected async logout(): Promise<void> {
    this.menu.set(null);
    await this.session.logout();
    await this.router.navigateByUrl('/login');
  }
}
