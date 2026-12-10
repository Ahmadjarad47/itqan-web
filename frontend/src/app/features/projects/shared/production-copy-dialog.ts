import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, model, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { ProjectStore } from '@application/state/project.store';
import { ToastService } from '@core/feedback/toast.service';
import { ProductionCopyPreview, Project } from '@domain/models';
import { addDays, todayIso } from '@domain/rules';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';

/** Wait after the last keystroke before asking the server what the copy would contain. */
const PREVIEW_PAUSE_MS = 400;

function megabytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(0, Math.round(bytes / 1024))} ك.ب`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} م.ب`;
}

/**
 * Part 19: "send to production". Takes the code (its prefix becomes the prefix of every component code), name, quantity and due
 * date of the copy, shows what the copy would contain and which component codes collide (dry run, nothing saved), then copies.
 */
@Component({
  selector: 'app-production-copy-dialog',
  imports: [Modal, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [(open)]="open" title="إرسال للإنتاج" [subtitle]="'نسخة مستقلة من القالب ' + template().code + ' بكل مكوّناته وإصداراته'" width="640px">
      <div class="form-grid">
        <label class="field">
          <span class="field__label">رمز المشروع الجديد *</span>
          <input class="input ltr" data-testid="copy-code" [value]="code()" placeholder="PRD1-A102" (input)="setCode($any($event.target).value)" />
          <span class="field__hint">الجزء قبل أول «-» بيصير بادئة رموز كل المكوّنات (RADP-4.3.4 ← PRD1-4.3.4)</span>
        </label>
        <label class="field">
          <span class="field__label">عدد الوحدات *</span>
          <input class="input" type="number" min="1" [value]="quantity()" (input)="quantity.set(+$any($event.target).value)" />
        </label>
        <label class="field span-full">
          <span class="field__label">اسم المشروع *</span>
          <input class="input" data-testid="copy-name" [value]="name()" (input)="name.set($any($event.target).value)" />
        </label>
        <label class="field">
          <span class="field__label">تاريخ التسليم *</span>
          <input class="input" type="date" [value]="dueDate()" (input)="dueDate.set($any($event.target).value)" />
        </label>
      </div>

      <section class="preview" aria-live="polite" data-testid="copy-preview">
        @if (previewError(); as error) {
          <p class="warn" role="alert"><app-icon name="alert" [size]="16" /> {{ error }}</p>
        } @else if (preview(); as p) {
          <dl class="counts">
            <div><dt>المكوّنات</dt><dd class="num">{{ p.nodeCount }}</dd></div>
            <div><dt>المتغيّرة</dt><dd class="num">{{ p.variableCount }}</dd></div>
            <div><dt>الإصدارات</dt><dd class="num">{{ p.versionCount }}</dd></div>
            <div><dt>علاقات التأثير</dt><dd class="num">{{ p.impactCount }}</dd></div>
            <div><dt>الملفات</dt><dd class="num">{{ p.fileCount }} ({{ size(p) }})</dd></div>
            <div><dt>عمليات التصنيع</dt><dd class="num">{{ p.operationCount }}</dd></div>
          </dl>
          @if (p.prefix) {
            <p class="subtle">بادئة الرموز الجديدة: <span class="code ltr">{{ p.prefix }}</span></p>
          }
          @if (p.conflicts.length) {
            <div class="conflicts" role="alert" data-testid="copy-conflicts">
              <strong><app-icon name="alert" [size]="15" /> رموز مستخدمة مسبقاً ({{ p.conflicts.length }}): غيّر رمز المشروع ليتغيّر الرمز البادئ</strong>
              <p class="ltr">{{ p.conflicts.join('، ') }}</p>
            </div>
          }
        } @else if (previewing()) {
          <p class="subtle" role="status">جارٍ حساب ما سيُنسخ…</p>
        } @else {
          <p class="subtle">اكتب رمز المشروع لتظهر محتويات النسخة.</p>
        }
      </section>

      <ng-container modal-actions>
        <button type="button" class="btn" (click)="open.set(false)">إلغاء</button>
        <button type="button" class="btn btn--primary" data-testid="copy-confirm" [disabled]="!canConfirm()" (click)="confirm()">
          <app-icon name="copy" [size]="16" /> نسخ للإنتاج
        </button>
      </ng-container>
    </app-modal>
  `,
  styles: `
    .preview {
      margin-top: 14px;
      padding: 12px 14px;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface-2);
      display: grid;
      gap: 10px;
    }
    .counts {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      margin: 0;
    }
    .counts div {
      display: grid;
      gap: 2px;
    }
    dt {
      font-size: 12px;
      color: var(--text-muted);
    }
    dd {
      margin: 0;
      font-weight: 700;
    }
    .conflicts {
      color: var(--danger);
    }
    .conflicts p {
      margin: 4px 0 0;
      word-break: break-word;
    }
    .warn {
      margin: 0;
      color: var(--danger);
      display: flex;
      gap: 6px;
      align-items: center;
    }
  `,
})
export class ProductionCopyDialog {
  private readonly projects = inject(ProjectStore);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly open = model(false);
  /** The template being sent to production. */
  readonly template = input.required<Project>();

  protected readonly code = signal('');
  protected readonly name = signal('');
  protected readonly quantity = signal(1);
  protected readonly dueDate = signal('');
  protected readonly preview = signal<ProductionCopyPreview | null>(null);
  protected readonly previewError = signal<string | null>(null);
  protected readonly previewing = signal(false);
  protected readonly saving = signal(false);

  private timer: ReturnType<typeof setTimeout> | undefined;
  private ticket = 0;

  /** The copy number this one will most likely get (the server numbers it). */
  private readonly nextNumber = computed(() => {
    const id = this.template().id;
    return this.projects.all().reduce((max, p) => (p.sourceProjectId === id ? Math.max(max, p.copyNumber ?? 0) : max), 0) + 1;
  });

  protected readonly canConfirm = computed(
    () =>
      !this.saving() &&
      !!this.code().trim() &&
      !!this.name().trim() &&
      this.quantity() >= 1 &&
      !!this.dueDate() &&
      !!this.preview() &&
      this.preview()!.conflicts.length === 0 &&
      !this.previewError(),
  );

  constructor() {
    // Opening the dialog starts a fresh draft from the template.
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        const template = this.template();
        this.code.set('');
        this.name.set(`${template.name} — إنتاج ${this.nextNumber()}`);
        this.quantity.set(template.productionQuantity);
        this.dueDate.set(template.dueDate || addDays(todayIso(), 90));
        this.preview.set(null);
        this.previewError.set(null);
        this.previewing.set(false);
      });
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected size(preview: ProductionCopyPreview): string {
    return megabytes(preview.fileBytes);
  }

  protected setCode(value: string): void {
    const code = value.trim().toUpperCase();
    this.code.set(code);
    this.preview.set(null);
    this.previewError.set(null);
    clearTimeout(this.timer);
    const ticket = ++this.ticket;
    if (!code) {
      this.previewing.set(false);
      return;
    }
    this.previewing.set(true);
    this.timer = setTimeout(() => void this.loadPreview(code, ticket), PREVIEW_PAUSE_MS);
  }

  private async loadPreview(code: string, ticket: number): Promise<void> {
    try {
      const result = await this.projects.previewProductionCopy(this.template().id, code);
      if (ticket === this.ticket) this.preview.set(result);
    } catch (error) {
      if (ticket === this.ticket) this.previewError.set(error instanceof Error ? error.message : 'تعذّر حساب محتويات النسخة');
    } finally {
      if (ticket === this.ticket) this.previewing.set(false);
    }
  }

  protected async confirm(): Promise<void> {
    if (!this.canConfirm()) return;
    this.saving.set(true);
    try {
      const result = await this.projects.createProductionCopy(this.template().id, {
        code: this.code(),
        name: this.name().trim(),
        productionQuantity: Math.max(1, Math.round(this.quantity())),
        dueDate: this.dueDate(),
      });
      this.open.set(false);
      this.toast.success(`تم إنشاء نسخة الإنتاج: ${result.nodeCount} مكوّن، منها ${result.variableCount} فيها إصدارات`, result.code);
      await this.router.navigate(['/projects', result.id]);
    } catch (error) {
      // 409 codes taken (with the list), 400 same prefix / copying a copy / too large, 503 storage unavailable: the server says which.
      this.toast.error('تعذّر إنشاء نسخة الإنتاج', error instanceof Error ? error.message : undefined);
    } finally {
      this.saving.set(false);
    }
  }
}
