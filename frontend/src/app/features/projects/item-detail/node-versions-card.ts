import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthorizationService } from '@application/auth/authorization.service';
import { BomStore } from '@application/state/bom.store';
import { ConfirmService } from '@core/feedback/confirm.service';
import { ToastService } from '@core/feedback/toast.service';
import { BomNode, EntityId, NodeVersion } from '@domain/models';
import { ConfigurationGateway } from '@domain/ports/configuration.gateway';
import { Icon } from '@shared/ui/icon/icon';

/**
 * Part 19: the component's versions on its page. Lists them (مسحوب / مستعمل / الحالي), adds, edits the description, retires or restores,
 * deletes unused ones, and picks the current version (K1: one of the active ones). A fixed or unclassified component gets a note and
 * a button that makes it variable. Impacts and the compatibility matrix stay on the versions and compatibility page.
 */
@Component({
  selector: 'app-node-versions-card',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card" data-testid="versions-card">
      <div class="card__header">
        <h2 class="card__title"><app-icon name="git-merge" [size]="18" /> الإصدارات</h2>
        <a class="btn btn--ghost btn--sm" [routerLink]="['/configuration', projectId()]"><app-icon name="layers" [size]="14" /> الإصدارات والمواءمة</a>
      </div>
      <div class="card__body stack">
        @if (node().variability === 'variable') {
          <label class="field">
            <span class="field__label">الإصدار الحالي</span>
            <select
              class="select"
              data-testid="current-version"
              [disabled]="!canEdit() || busy() || !active().length"
              (change)="setCurrent($any($event.target).value)"
            >
              @if (!current()) {
                <option value="" selected>— لم يُحدَّد —</option>
              }
              @for (v of active(); track v.id) {
                <option [value]="v.id" [selected]="v.current">{{ v.code }}{{ v.description ? ' — ' + v.description : '' }}</option>
              }
            </select>
          </label>

          <ul class="plain-list">
            @for (v of versions(); track v.id) {
              <li class="row wrap" data-testid="version-row">
                <span class="code" [style.font-weight]="v.current ? 700 : 400">{{ v.code }}</span>
                @if (v.current) { <span class="badge badge--accent badge--dot">الحالي</span> }
                @if (v.retired) { <span class="badge">مسحوب</span> }
                @if (v.used) { <span class="badge badge--accent">مستعمل</span> }
                @if (editingId() === v.id) {
                  <input class="input input--sm grow" [value]="draft()" (input)="draft.set($any($event.target).value)" (keydown.enter)="saveDescription(v)" (keydown.escape)="editingId.set(null)" />
                  <button type="button" class="btn btn--sm btn--primary" [disabled]="busy()" (click)="saveDescription(v)">حفظ</button>
                  <button type="button" class="btn btn--sm btn--ghost" (click)="editingId.set(null)">إلغاء</button>
                } @else {
                  <span class="subtle grow">{{ v.description || '—' }}</span>
                  @if (canEdit()) {
                    <button type="button" class="btn btn--ghost btn--icon btn--sm" aria-label="تعديل الوصف" (click)="edit(v)"><app-icon name="edit" [size]="15" /></button>
                    <button type="button" class="btn btn--ghost btn--sm" [disabled]="busy()" (click)="toggleRetired(v)">{{ v.retired ? 'استرجاع' : 'سحب' }}</button>
                    <button type="button" class="btn btn--ghost btn--icon btn--sm" aria-label="حذف" [disabled]="v.used || busy()" [title]="v.used ? 'الإصدار المستعمل لا يُحذف' : 'حذف'" (click)="remove(v)"><app-icon name="trash" [size]="15" /></button>
                  }
                }
              </li>
            } @empty {
              <li class="subtle">لا توجد إصدارات بعد.</li>
            }
          </ul>

          @if (canEdit()) {
            <div class="row">
              <input class="input grow" data-testid="new-version" placeholder="وصف الإصدار الجديد" [value]="newNote()" (input)="newNote.set($any($event.target).value)" (keydown.enter)="add()" />
              <button type="button" class="btn" [disabled]="busy()" (click)="add()"><app-icon name="plus" [size]="15" /> إضافة إصدار</button>
            </div>
          }
        } @else {
          <p class="subtle" data-testid="not-variable">
            {{ node().variability === 'fixed' ? 'هذا المكوّن ثابت: تصميم واحد بدون إصدارات.' : 'هذا المكوّن غير مصنّف بعد، لذلك ليست له إصدارات.' }}
          </p>
          @if (canEdit()) {
            <button type="button" class="btn" data-testid="make-variable" [disabled]="busy()" (click)="makeVariable()"><app-icon name="git-merge" [size]="15" /> صنّفه متغير</button>
          }
        }
      </div>
    </section>
  `,
})
export class NodeVersionsCard {
  private readonly gateway = inject(ConfigurationGateway);
  private readonly bom = inject(BomStore);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly auth = inject(AuthorizationService);

  readonly node = input.required<BomNode>();
  readonly projectId = input.required<EntityId>();

  protected readonly versions = signal<readonly NodeVersion[]>([]);
  protected readonly busy = signal(false);
  protected readonly newNote = signal('');
  protected readonly editingId = signal<EntityId | null>(null);
  protected readonly draft = signal('');

  protected readonly canEdit = computed(() => this.auth.can('bom.edit'));
  protected readonly active = computed(() => this.versions().filter((v) => !v.retired));
  protected readonly current = computed(() => this.versions().find((v) => v.current));

  constructor() {
    // The versions are read again whenever the component changes (its version moves with every change of a version or of the current one).
    effect(() => {
      const node = this.node();
      void node.version;
      if (node.variability !== 'variable') {
        untracked(() => this.versions.set([]));
        return;
      }
      untracked(() => void this.load(node.id));
    });
  }

  private async load(nodeId: EntityId): Promise<void> {
    try {
      const versions = await this.gateway.versions(nodeId);
      if (this.node().id === nodeId) this.versions.set(versions);
    } catch (error) {
      this.toast.error('تعذّر تحميل الإصدارات', error instanceof Error ? error.message : undefined);
    }
  }

  /** Runs a change, then reads the component again (its ETag moved) and the versions. */
  private async run(change: () => Promise<unknown>, failure: string, success?: string): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    const nodeId = this.node().id;
    try {
      await change();
      await this.bom.refresh(nodeId);
      await this.load(nodeId);
      if (success) this.toast.success(success);
      return true;
    } catch (error) {
      // The server says why: a relation that needs a matrix, a retired version, a version in use.
      this.toast.error(failure, error instanceof Error ? error.message : undefined);
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  protected setCurrent(versionId: EntityId): void {
    if (!versionId || this.current()?.id === versionId) return;
    void this.run(() => this.gateway.setCurrentVersion(this.node().id, (this.latest().version ?? 0), versionId), 'تعذّر تغيير الإصدار الحالي', 'تغيّر الإصدار الحالي').then((ok) => {
      // A refused change leaves the select showing the old choice.
      if (!ok) this.versions.update((list) => [...list]);
    });
  }

  /** The held copy of the component: its version is the ETag the server expects. */
  private latest(): BomNode {
    return this.bom.find(this.node().id) ?? this.node();
  }

  protected async add(): Promise<void> {
    const note = this.newNote().trim();
    const ok = await this.run(() => this.gateway.addVersion(this.node().id, note, null, []), 'تعذّرت إضافة الإصدار', 'أُضيف الإصدار');
    if (ok) this.newNote.set('');
  }

  protected edit(version: NodeVersion): void {
    this.draft.set(version.description);
    this.editingId.set(version.id);
  }

  protected async saveDescription(version: NodeVersion): Promise<void> {
    const ok = await this.run(() => this.gateway.updateVersion(version, this.draft().trim(), version.materialId, version.retired), 'تعذّر حفظ الوصف');
    if (ok) this.editingId.set(null);
  }

  protected toggleRetired(version: NodeVersion): void {
    void this.run(() => this.gateway.updateVersion(version, version.description, version.materialId, !version.retired), 'تعذّر تغيير حالة الإصدار');
  }

  protected async remove(version: NodeVersion): Promise<void> {
    const accepted = await this.confirm.ask({
      title: 'حذف الإصدار',
      message: `سيُحذف ${version.code} مع توافقه. الإصدار المستعمل في تهيئة إنتاج لا يُحذف.`,
      confirmLabel: 'حذف',
    });
    if (accepted) await this.run(() => this.gateway.removeVersion(version), 'تعذّر حذف الإصدار');
  }

  /** Becoming variable adds `v1` and makes it current. The role and criteria already on the component are kept. */
  protected async makeVariable(): Promise<void> {
    await this.run(
      async () => {
        const item = (await this.gateway.items(this.projectId())).find((i) => i.nodeId === this.node().id);
        await this.gateway.classify(this.node().id, (this.latest().version ?? 0), {
          variability: 'variable',
          criteria: item?.criteria ?? [],
          note: '',
          influenceRole: item?.influenceRole ?? null,
        });
      },
      'تعذّر تصنيف المكوّن',
      'صُنّف المكوّن متغيراً وانضاف الإصدار v1',
    );
  }
}
