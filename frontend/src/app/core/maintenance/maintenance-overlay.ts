import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Icon } from '@shared/ui/icon/icon';
import { MaintenanceService } from './maintenance.service';

/** Full-screen cover shown while the system is being restored, and the result once it is over. */
@Component({
  selector: 'app-maintenance-overlay',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (maintenance.visible()) {
      <div class="overlay" role="alertdialog" aria-modal="true" aria-labelledby="maintenance-title" aria-live="assertive">
        <div class="box">
          @if (maintenance.phase() === 'running') {
            <span class="spinner" aria-hidden="true"></span>
            <h2 id="maintenance-title">النظام قيد الاستعادة…</h2>
            <p>تجري الآن استعادة نسخة احتياطية. يرجى الانتظار وعدم إغلاق هذه الصفحة؛ سيتوقف النظام عن الاستجابة إلى أن تنتهي العملية.</p>
          } @else {
            @let outcome = maintenance.outcome();
            @if (outcome && !outcome.success) {
              <span class="icon danger"><app-icon name="x-circle" [size]="30" /></span>
              <h2 id="maintenance-title">تعذّرت الاستعادة</h2>
              <p>{{ outcome.message || 'لم تكتمل الاستعادة. راجع النسخة الاحتياطية المأخوذة قبل الاستعادة عند تسجيل الدخول.' }}</p>
            } @else {
              <span class="icon ok"><app-icon name="check-circle" [size]="30" /></span>
              <h2 id="maintenance-title">انتهت الاستعادة</h2>
              <p>{{ outcome?.message || 'اكتملت الاستعادة بنجاح.' }}</p>
            }
            <p class="note">أُنهيت جميع الجلسات، لذلك يلزم تسجيل الدخول من جديد.</p>
            <button type="button" class="btn btn--primary" (click)="maintenance.signInAgain()">الانتقال إلى تسجيل الدخول</button>
          }
        </div>
      </div>
    }
  `,
  styles: `
    .overlay {
      position: fixed;
      inset: 0;
      z-index: 10000;
      display: grid;
      place-items: center;
      padding: 24px;
      background: color-mix(in srgb, var(--bg) 88%, transparent);
      backdrop-filter: blur(8px);
    }
    .box {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 14px;
      max-width: 460px;
      padding: 32px 28px;
      text-align: center;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-xs);
    }
    h2 {
      margin: 0;
      font-size: 20px;
    }
    p {
      margin: 0;
      color: var(--text-muted);
      line-height: 1.8;
    }
    .note {
      font-size: 13px;
    }
    .icon {
      display: grid;
      place-items: center;
      width: 56px;
      height: 56px;
      border-radius: 50%;
    }
    .icon.ok {
      color: var(--success);
      background: var(--success-soft);
    }
    .icon.danger {
      color: var(--danger);
      background: var(--danger-soft);
    }
    .spinner {
      width: 44px;
      height: 44px;
      border: 4px solid var(--border-strong);
      border-top-color: var(--primary);
      border-radius: 50%;
      animation: turn 0.9s linear infinite;
    }
    @keyframes turn {
      to {
        transform: rotate(360deg);
      }
    }
  `,
})
export class MaintenanceOverlay {
  protected readonly maintenance = inject(MaintenanceService);
}
