import { inject, Injectable, signal } from '@angular/core';
import { AttachmentKind, ATTACHMENT_RULES, FileTypeRule } from '@domain/models';
import { FileTypeGateway } from '@domain/ports/file-type.gateway';

/** The allowed extensions of each attachment kind: the administrator's lists, with the built-in ones as a fallback. */
@Injectable({ providedIn: 'root' })
export class FileTypeStore {
  private readonly gateway = inject(FileTypeGateway);
  private readonly rules = signal<readonly FileTypeRule[]>([]);
  private pending: Promise<void> | null = null;
  private loaded = false;

  readonly items = this.rules.asReadonly();

  /** Reads the lists once; calls made meanwhile share the same request. A failure keeps the built-in lists. */
  load(force = false): Promise<void> {
    if (this.loaded && !force) return Promise.resolve();
    this.pending ??= this.gateway
      .list()
      .then((items) => {
        this.rules.set(items);
        this.loaded = true;
      })
      .catch(() => undefined)
      .finally(() => (this.pending = null));
    return this.pending;
  }

  /** Reads the lists again and reports failure (the admin screen needs to know). */
  async reload(): Promise<void> {
    this.rules.set(await this.gateway.list());
    this.loaded = true;
  }

  find(kind: AttachmentKind): FileTypeRule | undefined {
    return this.rules().find((rule) => rule.kind === kind);
  }

  /** Reactive: the stored list of a kind, or the built-in one until it is loaded. */
  extensionsFor(kind: AttachmentKind): readonly string[] {
    return this.find(kind)?.extensions ?? ATTACHMENT_RULES[kind].extensions;
  }

  /** Reactive: every extension any kind allows (the component page takes files of all kinds). */
  allExtensions(): readonly string[] {
    const kinds = Object.keys(ATTACHMENT_RULES) as AttachmentKind[];
    return [...new Set(kinds.flatMap((kind) => this.extensionsFor(kind)))];
  }

  async save(kind: AttachmentKind, extensions: readonly string[]): Promise<FileTypeRule> {
    const current = this.find(kind);
    if (!current) throw new Error('File types are not loaded.');
    const saved = await this.gateway.save(kind, extensions, current.version);
    this.rules.update((items) => items.map((rule) => (rule.kind === kind ? saved : rule)));
    return saved;
  }
}
