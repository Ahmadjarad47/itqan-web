import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FileTypeStore } from '@application/state/file-type.store';
import { ToastService } from '@core/feedback/toast.service';
import { AttachmentKind, EXTENSION_PATTERN, FileTypeRule, normalizeExtension } from '@domain/models';
import { ApiError } from '@infrastructure/http/api-error';
import { Icon } from '@shared/ui/icon/icon';
import { PageHeader } from '@shared/ui/page-header/page-header';

interface Draft {
  readonly extensions: readonly string[];
  readonly input: string;
  readonly error: string;
}

/** Allowed file types: the extensions each attachment kind accepts, edited by an administrator. */
@Component({
  selector: 'app-file-types-page',
  imports: [PageHeader, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './file-types-page.html',
  styleUrl: './file-types-page.scss',
})
export class FileTypesPage {
  private readonly store = inject(FileTypeStore);
  private readonly toast = inject(ToastService);

  protected readonly drafts = signal<Partial<Record<AttachmentKind, Draft>>>({});
  protected readonly saving = signal<AttachmentKind | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);

  protected readonly cards = computed(() =>
    this.store.items().map((rule) => {
      const draft = this.drafts()[rule.kind];
      const extensions = draft?.extensions ?? rule.extensions;
      const input = draft?.input ?? '';
      const changed = !sameList(extensions, rule.extensions);
      // What is still typed in the box counts: Save adds it first.
      const canSave = (changed || !!input.trim()) && (extensions.length > 0 || !!input.trim());
      return { rule, extensions, input, error: draft?.error ?? '', changed, canSave };
    }),
  );

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadFailed.set(false);
    try {
      await this.store.reload();
    } catch (error) {
      this.loadFailed.set(true);
      this.toast.error('تعذّر تحميل أنواع الملفات', message(error));
    } finally {
      this.loading.set(false);
    }
  }

  private patch(rule: FileTypeRule, changes: Partial<Draft>): void {
    const current = this.drafts()[rule.kind] ?? { extensions: rule.extensions, input: '', error: '' };
    this.drafts.update((all) => ({ ...all, [rule.kind]: { ...current, ...changes } }));
  }

  protected onInput(rule: FileTypeRule, event: Event): void {
    const el = event.target as HTMLInputElement;
    // A comma ends an extension, as Enter does.
    if (el.value.includes(',')) {
      this.commit(rule, el);
      return;
    }
    this.patch(rule, { input: el.value, error: '' });
  }

  /**
   * Enter adds what is typed. With an input method or Windows' "text suggestions" on, the Enter keydown arrives
   * as key "Process" (keyCode 229) while a word is being composed, so keyup below catches that case.
   */
  protected onKeydown(rule: FileTypeRule, event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    this.commit(rule, event.target as HTMLInputElement);
  }

  protected onKeyup(rule: FileTypeRule, event: KeyboardEvent): void {
    const el = event.target as HTMLInputElement;
    if (event.key === 'Enter' && el.value.trim()) this.commit(rule, el);
  }

  protected add(rule: FileTypeRule, el: HTMLInputElement): void {
    this.commit(rule, el);
    el.focus();
  }

  /** Adds what is typed (several extensions may be separated by commas); a bad one stays in the box with a message. */
  private commit(rule: FileTypeRule, el: HTMLInputElement): void {
    const list = [...(this.drafts()[rule.kind]?.extensions ?? rule.extensions)];
    const rest: string[] = [];
    let error = '';
    for (const part of el.value.split(',')) {
      const ext = normalizeExtension(part);
      if (!ext) continue;
      if (!EXTENSION_PATTERN.test(ext)) {
        error = `الامتداد «${part.trim()}» غير صالح: حروف إنجليزية وأرقام فقط، حتى 15 خانة.`;
        rest.push(part.trim());
      } else if (!list.includes(ext)) {
        list.push(ext);
      }
    }
    el.value = rest.join(',');
    this.patch(rule, { extensions: list, input: el.value, error });
  }

  protected remove(rule: FileTypeRule, ext: string): void {
    const list = (this.drafts()[rule.kind]?.extensions ?? rule.extensions).filter((e) => e !== ext);
    this.patch(rule, { extensions: list, error: '' });
  }

  protected reset(rule: FileTypeRule): void {
    this.drafts.update((all) => {
      const { [rule.kind]: _removed, ...others } = all;
      return others;
    });
  }

  protected async save(rule: FileTypeRule, el: HTMLInputElement): Promise<void> {
    // An extension typed but not yet added is added now, so it is not lost.
    if (el.value.trim()) {
      this.commit(rule, el);
      if (this.drafts()[rule.kind]?.error) return;
    }
    const draft = this.drafts()[rule.kind];
    if (!draft || !draft.extensions.length) return;
    this.saving.set(rule.kind);
    try {
      await this.store.save(rule.kind, draft.extensions);
      this.reset(rule);
      this.toast.success('تم حفظ أنواع الملفات', rule.label);
    } catch (error) {
      this.patch(rule, { error: message(error) });
      this.toast.error('تعذّر الحفظ', message(error));
    } finally {
      this.saving.set(null);
    }
  }
}

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((value, index) => value === b[index]);
const message = (error: unknown) => (error instanceof ApiError ? error.message : 'حدث خطأ غير متوقع.');
