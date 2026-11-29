import { computed, inject, signal } from '@angular/core';
import { ToastService } from '@core/feedback/toast.service';
import { CustomFieldEntity, CustomFieldValue, Entity, EntityId, HasCustomFields } from '@domain/models';
import { CustomValuesGateway, RemoteRepository } from '@domain/ports/repositories';
import { CustomFieldRegistry } from './custom-field-registry';
import { ReportsRevision } from './reports-revision';

/** Signal-based in-memory state shared by every aggregate store. */
export abstract class EntityState<T extends Entity> {
  protected readonly state = signal<readonly T[]>([]);

  readonly all = this.state.asReadonly();
  readonly byId = computed(() => new Map(this.state().map((entity) => [entity.id, entity] as const)));

  protected abstract fetchAll(): Promise<T[]>;

  async load(): Promise<void> {
    this.state.set((await this.fetchAll()).map((entity) => this.normalize(entity)));
  }

  /** Forgets every record (another employee is signing in, or this one may no longer read them). */
  reset(): void {
    this.state.set([]);
  }

  /** Fills defaults for fields added after the entity was first stored. */
  protected normalize(entity: T): T {
    return entity;
  }

  find(id: EntityId | null | undefined): T | undefined {
    return id ? this.byId().get(id) : undefined;
  }

  protected replaceLocal(id: EntityId, next: T): void {
    this.state.update((items) => items.map((item) => (item.id === id ? next : item)));
  }
}

/**
 * Server-backed store. The server owns ids and versions:
 *  - `add` waits for the server and returns the saved record (with its real id);
 *  - `edit`, `command` and `drop` update the screen at once, then send the change in order.
 *    When the server refuses (stale version, a rule, permissions) the store reloads from the server and tells the user.
 */
export abstract class RemoteEntityStore<T extends Entity, TDraft = Omit<T, 'id' | 'version'>> extends EntityState<T> {
  protected abstract readonly repository: RemoteRepository<T, TDraft>;
  protected readonly toast = inject(ToastService);
  /** True for records the server's reports (hierarchy, Gantt, make pool) are built from: every saved change moves the reports' revision. */
  protected readonly feedsReports: boolean = false;
  private readonly reportsRevision = inject(ReportsRevision);

  /** Calls to the server for one record run one after another, each with the version the previous one returned. */
  private readonly queues = new Map<EntityId, Promise<unknown>>();
  private readonly pending = new Map<EntityId, number>();

  protected fetchAll(): Promise<T[]> {
    return this.repository.getAll();
  }

  /** The kind of record in the custom-fields part; null when this record has no dynamic fields. */
  protected readonly customFieldEntity: CustomFieldEntity | null = null;
  private readonly customValues = inject(CustomValuesGateway);
  private readonly fieldRegistry = inject(CustomFieldRegistry);

  /** Writes one dynamic (custom) field value on the record: all its values are saved together. */
  setCustomField(id: EntityId, fieldId: EntityId, value: CustomFieldValue): void {
    const current = this.find(id) as (T & HasCustomFields) | undefined;
    this.saveCustomFields(id, { ...(current?.customFields ?? {}), [fieldId]: value });
  }

  /** Replaces the record's dynamic values (only active definitions are sent; the server clears what is left out). */
  saveCustomFields(id: EntityId, values: Readonly<Record<string, CustomFieldValue>>): void {
    const entity = this.customFieldEntity;
    if (!entity) return;
    const sent = Object.fromEntries(Object.entries(values).filter(([fieldId]) => this.fieldRegistry.isActive(entity, fieldId)));
    this.command(id, (record) => ({ ...record, customFields: { ...(record as HasCustomFields).customFields, ...values } }), async (latest) => {
      const saved = await this.customValues.save(entity, id, latest.version ?? 0, sent);
      return { ...latest, customFields: saved.values, version: saved.version };
    });
  }

  protected async add(draft: TDraft): Promise<T> {
    const saved = this.normalize(await this.repository.create(draft));
    this.state.update((items) => [...items, saved]);
    this.reportsChanged();
    return saved;
  }

  protected reportsChanged(): void {
    if (this.feedsReports) this.reportsRevision.bump();
  }

  /** Keeps records a paged screen fetched, so its detail screens and edits find them. Records being saved are left alone. */
  remember(records: readonly T[]): void {
    const fresh = new Map(records.filter((r) => !this.pending.get(r.id)).map((r) => [r.id, this.normalize(r)] as const));
    this.state.update((items) => [
      ...items.map((item) => {
        const next = fresh.get(item.id);
        if (!next) return item;
        fresh.delete(item.id);
        return this.merge(next, item);
      }),
      ...fresh.values(),
    ]);
  }

  /** The record, read from the server when no screen has listed it yet; undefined when it cannot be read. */
  async ensure(id: EntityId | null | undefined): Promise<T | undefined> {
    if (!id) return undefined;
    if (!this.find(id)) {
      try {
        this.remember([await this.fetchOne(id)]);
      } catch {
        return undefined;
      }
    }
    return this.find(id);
  }

  /** Adds a record the server already created (for example as part of another command). */
  protected adopt(entity: T): T {
    const saved = this.normalize(entity);
    this.state.update((items) => (items.some((i) => i.id === saved.id) ? items.map((i) => (i.id === saved.id ? saved : i)) : [...items, saved]));
    return saved;
  }

  protected edit(id: EntityId, change: Partial<T> | ((entity: T) => T)): T | undefined {
    return this.command(id, change, (latest) => this.repository.update(latest));
  }

  /**
   * Applies `change` on screen now, then runs `call` with the latest local copy.
   * `call` returns the record as the server now has it.
   */
  protected command(id: EntityId, change: Partial<T> | ((entity: T) => T) | null, call: (latest: T) => Promise<T>): T | undefined {
    const current = this.find(id);
    if (!current) return undefined;
    const next = change === null ? current : typeof change === 'function' ? change(current) : { ...current, ...change };
    if (change !== null) this.replaceLocal(id, next);

    this.pending.set(id, (this.pending.get(id) ?? 0) + 1);
    const run = async () => {
      try {
        const latest = this.find(id);
        if (!latest) return;
        const saved = this.merge(this.normalize(await call(latest)), this.find(id));
        // Later edits are still queued: keep them on screen and only take the new version.
        const rest = (this.pending.get(id) ?? 1) - 1;
        const local = this.find(id);
        this.replaceLocal(id, rest > 0 && local ? { ...local, version: saved.version } : saved);
        this.reportsChanged();
      } catch (error) {
        await this.recover(error, [id]);
      } finally {
        this.pending.set(id, (this.pending.get(id) ?? 1) - 1);
      }
    };
    this.queues.set(id, (this.queues.get(id) ?? Promise.resolve()).then(run));
    return next;
  }

  /** Keeps on screen what the server's reply does not carry (files not read yet, the image). */
  protected merge(saved: T, _current: T | undefined): T {
    return saved;
  }

  /**
   * Another person changed (or deleted) a record: read it again, unless this screen still has its own changes on the way
   * for it. A record the server no longer knows is dropped.
   */
  async syncOne(id: EntityId, action: 'created' | 'updated' | 'deleted'): Promise<void> {
    if (action === 'deleted') {
      if (!this.pending.get(id)) this.state.update((items) => items.filter((item) => item.id !== id));
      return;
    }
    if (this.pending.get(id)) return;
    try {
      const fresh = await this.fetchOne(id);
      const current = this.find(id);
      // A reply that was already on its way when this screen saved is older than what is shown: ignore it.
      const older = current?.version !== undefined && fresh.version !== undefined && fresh.version < current.version;
      if (!this.pending.get(id) && !older) this.adopt(this.merge(this.normalize(fresh), current));
    } catch (error) {
      if (typeof error === 'object' && error && 'status' in error && (error as { status: number }).status === 404) {
        this.state.update((items) => items.filter((item) => item.id !== id));
      }
      // Anything else (no permission to read it, a lost connection): the next full load puts the screen right.
    }
  }

  protected fetchOne(id: EntityId): Promise<T> {
    return this.repository.get(id);
  }

  /** Waits until every change made so far has reached the server. */
  async settled(): Promise<void> {
    await Promise.all([...this.queues.values()]);
  }

  protected async drop(predicate: (entity: T) => boolean): Promise<boolean> {
    const removed = this.state().filter(predicate);
    if (!removed.length) return true;
    this.state.update((items) => items.filter((item) => !predicate(item)));
    try {
      // The server deletes a record together with what hangs under it, so a missing child is not an error.
      for (const entity of removed) {
        await this.repository.delete(entity).catch((error: unknown) => {
          if (!(error instanceof Error && 'status' in error && error.status === 404)) throw error;
        });
      }
      this.reportsChanged();
      return true;
    } catch (error) {
      await this.recover(error, removed.map((entity) => entity.id));
      return false;
    }
  }

  /**
   * Puts the screen back in line with the server after a refused change and tells the user why. `ids` are the records the
   * change touched: only they are read again, because reading the list would lose the records a paged screen remembered.
   */
  protected async recover(error: unknown, ids?: readonly EntityId[]): Promise<void> {
    const status = typeof error === 'object' && error && 'status' in error ? (error as { status: number }).status : 0;
    const message = error instanceof Error ? error.message : 'تعذّر حفظ التغيير.';
    this.toast.error(status === 412 ? 'تغيّر هذا السجل من مستخدم آخر' : 'تعذّر حفظ التغيير', status === 412 ? 'أُعيد تحميل أحدث نسخة.' : message);
    if (ids) await Promise.all(ids.map((id) => this.reread(id)));
    else await this.load().catch(() => undefined);
    this.reportsChanged();
  }

  /** Replaces the screen's copy with the server's; a record the server no longer has is dropped. */
  private async reread(id: EntityId): Promise<void> {
    try {
      this.adopt(this.merge(this.normalize(await this.fetchOne(id)), this.find(id)));
    } catch (error) {
      if (typeof error === 'object' && error && 'status' in error && (error as { status: number }).status === 404) {
        this.state.update((items) => items.filter((item) => item.id !== id));
      }
    }
  }
}

