import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthorizationService } from '@application/auth/authorization.service';
import { ApplicationState } from '@application/bootstrap';
import { SessionStore } from '@application/state/session.store';
import { firstAllowedLink } from '@core/auth/permission.guard';
import { ToastService } from '@core/feedback/toast.service';
import { ApiError } from '@infrastructure/http/api-error';
import { Icon } from '@shared/ui/icon/icon';
import { Logo } from '@shared/ui/logo/logo';

/**
 * Shown after a first sign-in or an administrator's reset, until the employee picks their own password; also opened from the user menu to
 * change it at will (then it can be left without changing anything).
 */
@Component({
  selector: 'app-change-password-page',
  imports: [Icon, Logo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './auth-page.scss',
  template: `
    <main class="auth">
      <form class="auth__card enter-fade-up" (submit)="$event.preventDefault(); submit()" novalidate>
        <app-logo variant="color" [size]="64" />
        <h1>تغيير كلمة السر</h1>
        <p class="auth__lead">{{ forced() ? 'يجب اختيار كلمة سر جديدة قبل المتابعة' : 'اختر كلمة سر جديدة لحسابك' }}: 8 أحرف على الأقل، فيها حرف ورقم.</p>

        <label class="field">
          <span class="field__label">كلمة السر الحالية</span>
          <input id="current" class="input" type="password" autocomplete="current-password" dir="ltr" [value]="current()" (input)="current.set($any($event.target).value)" />
        </label>
        <label class="field">
          <span class="field__label">كلمة السر الجديدة</span>
          <input id="next" class="input" type="password" autocomplete="new-password" dir="ltr" [value]="next()" (input)="next.set($any($event.target).value)" />
        </label>
        <label class="field">
          <span class="field__label">تأكيد كلمة السر الجديدة</span>
          <input id="confirm" class="input" type="password" autocomplete="new-password" dir="ltr" [value]="confirm()" (input)="confirm.set($any($event.target).value)" />
        </label>

        @if (error()) {
          <p class="auth__error" role="alert" data-testid="auth-error">{{ error() }}</p>
        }

        <button type="submit" class="btn btn--primary auth__submit" [disabled]="busy()">
          <app-icon name="check" [size]="16" /> {{ forced() ? 'حفظ ومتابعة' : 'حفظ كلمة السر' }}
        </button>
        @if (forced()) {
          <button type="button" class="btn auth__submit" (click)="logout()">تسجيل الخروج</button>
        } @else {
          <button type="button" class="btn auth__submit" (click)="back()">رجوع دون تغيير</button>
        }
      </form>
    </main>
  `,
})
export class ChangePasswordPage {
  private readonly session = inject(SessionStore);
  private readonly auth = inject(AuthorizationService);
  private readonly data = inject(ApplicationState);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly toast = inject(ToastService);

  /** Signed in with a password that must change (first sign-in, reset): the page cannot be left except by signing out. */
  protected readonly forced = computed(() => this.session.mustChangePassword());

  protected readonly current = signal('');
  protected readonly next = signal('');
  protected readonly confirm = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    if (this.next() !== this.confirm()) {
      this.error.set('تأكيد كلمة السر لا يطابق الجديدة.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    const forced = this.forced();
    try {
      await this.session.changePassword(this.current(), this.next());
      if (forced) {
        this.data.reset();
        await this.router.navigateByUrl(firstAllowedLink(this.auth));
      } else {
        this.toast.success('تم تغيير كلمة السر', 'أُنهيت جلساتك على الأجهزة الأخرى.');
        this.back();
      }
    } catch (error) {
      this.error.set(error instanceof ApiError ? error.message : 'تعذّر تغيير كلمة السر.');
    } finally {
      this.busy.set(false);
    }
  }

  /** Back to the page the menu was opened from (or the landing page when the tab was opened here). */
  protected back(): void {
    if (window.history.length > 1) this.location.back();
    else void this.router.navigateByUrl(firstAllowedLink(this.auth));
  }

  protected async logout(): Promise<void> {
    await this.session.logout();
    await this.router.navigateByUrl('/login');
  }
}
