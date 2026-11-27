import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthorizationService } from '@application/auth/authorization.service';
import { ApplicationState } from '@application/bootstrap';
import { SessionStore } from '@application/state/session.store';
import { firstAllowedLink } from '@core/auth/permission.guard';
import { ApiError } from '@infrastructure/http/api-error';
import { Icon } from '@shared/ui/icon/icon';
import { Logo } from '@shared/ui/logo/logo';

@Component({
  selector: 'app-login-page',
  imports: [Icon, Logo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './auth-page.scss',
  template: `
    <main class="auth">
      <form class="auth__card enter-fade-up" (submit)="$event.preventDefault(); submit()" novalidate>
        <app-logo variant="color" [size]="64" />
        <h1>تسجيل الدخول</h1>
        <p class="auth__lead">أدخل بيانات حسابك للمتابعة.</p>

        <label class="field">
          <span class="field__label">البريد الإلكتروني</span>
          <input id="email" class="input" type="email" autocomplete="username" dir="ltr" [value]="email()" (input)="email.set($any($event.target).value)" />
        </label>
        <label class="field">
          <span class="field__label">كلمة السر</span>
          <input id="password" class="input" type="password" autocomplete="current-password" dir="ltr" [value]="password()" (input)="password.set($any($event.target).value)" />
        </label>

        @if (error()) {
          <p class="auth__error" role="alert" data-testid="auth-error">{{ error() }}</p>
        }

        <button type="submit" class="btn btn--primary auth__submit" [disabled]="busy()">
          <app-icon name="check" [size]="16" /> {{ busy() ? 'جارٍ الدخول…' : 'دخول' }}
        </button>
      </form>
    </main>
  `,
})
export class LoginPage {
  private readonly session = inject(SessionStore);
  private readonly auth = inject(AuthorizationService);
  private readonly data = inject(ApplicationState);
  private readonly router = inject(Router);

  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    if (!this.email().trim() || !this.password()) {
      this.error.set('أدخل البريد الإلكتروني وكلمة السر.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      await this.session.login(this.email().trim(), this.password());
      if (this.session.mustChangePassword()) {
        await this.router.navigateByUrl('/change-password');
        return;
      }
      await this.data.load();
      await this.router.navigateByUrl(firstAllowedLink(this.auth));
    } catch (error) {
      this.error.set(error instanceof ApiError ? error.message : 'تعذّر تسجيل الدخول.');
    } finally {
      this.busy.set(false);
    }
  }
}
