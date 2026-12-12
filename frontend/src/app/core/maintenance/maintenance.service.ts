import { computed, inject, Injectable, signal } from '@angular/core';
import { SessionStore } from '@application/state/session.store';
import { MaintenanceOutcome } from '@domain/models';
import { BackupGateway } from '@domain/ports/backup.gateway';

export const MAINTENANCE_POLL_MS = 3000;
/** The restore this tab started, kept across the reload that ends a revoked session, so the overlay comes back and shows how it ended. */
export const PENDING_RESTORE_KEY = 'erp101.restore.pending';
/** A remembered restore older than this is forgotten (the tab was left open, the server was reset…). */
const PENDING_RESTORE_MAX_MS = 6 * 60 * 60 * 1000;

export type MaintenancePhase = 'idle' | 'running' | 'finished';

/**
 * The system-wide maintenance state. A restore takes the whole system down for its duration: every call gets 503 `System.Maintenance`.
 * Once that is seen (or the admin starts a restore here), this polls the anonymous status endpoint until it ends,
 * then shows how it went; the only way on is the sign-in page, because every session is revoked by a restore.
 */
@Injectable({ providedIn: 'root' })
export class MaintenanceService {
  private readonly gateway = inject(BackupGateway);
  private readonly session = inject(SessionStore);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private seenActive = false;
  /** Set when the admin started the restore here: only the outcome naming this safety backup ends the wait. */
  private expected: string | null = null;

  readonly phase = signal<MaintenancePhase>('idle');
  readonly outcome = signal<MaintenanceOutcome | null>(null);
  readonly visible = computed(() => this.phase() !== 'idle');

  constructor() {
    // A restore revokes every session; the next call of this tab then ends the session and reloads the app. Pick the wait up again.
    const pending = readPending();
    if (pending) this.enter({ safetyBackupId: pending });
  }

  /**
   * A request was refused with 503 `System.Maintenance`, or the admin just started a restore here (`safetyBackupId` from the server's answer):
   * show the overlay and watch the server. A just-started restore first makes its safety backup, which may take minutes before maintenance
   * begins, and meanwhile the server still reports the previous restore's outcome — so then only this restore's outcome ends the wait.
   */
  enter(options: { safetyBackupId?: string } = {}): void {
    if (this.phase() !== 'idle') return;
    this.phase.set('running');
    this.outcome.set(null);
    this.expected = options.safetyBackupId ?? null;
    this.seenActive = this.expected === null;
    if (this.expected && readPending() !== this.expected) writePending(this.expected);
    this.schedule(this.expected ? 0 : MAINTENANCE_POLL_MS);
  }

  /** Leaves for the sign-in page with nothing of the old session kept (all its tokens were revoked). */
  signInAgain(): void {
    this.stop();
    writePending(null);
    void this.session.abandon();
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule(delay: number): void {
    this.stop();
    this.timer = setTimeout(() => void this.poll(), delay);
  }

  private async poll(): Promise<void> {
    if (this.phase() !== 'running') return;
    try {
      const status = await this.gateway.maintenance();
      if (status.active) {
        this.seenActive = true;
      } else if (this.expected ? status.outcome?.safetyBackupId === this.expected : this.seenActive) {
        this.outcome.set(status.outcome);
        this.phase.set('finished');
        return;
      }
    } catch {
      // The server is restarting or unreachable for a moment: keep waiting.
    }
    if (this.phase() === 'running') this.schedule(MAINTENANCE_POLL_MS);
  }
}

function readPending(): string | null {
  try {
    const raw = sessionStorage.getItem(PENDING_RESTORE_KEY);
    if (!raw) return null;
    const { id, since } = JSON.parse(raw) as { id?: unknown; since?: unknown };
    if (typeof id === 'string' && typeof since === 'number' && Date.now() - since < PENDING_RESTORE_MAX_MS) return id;
    sessionStorage.removeItem(PENDING_RESTORE_KEY);
  } catch {
    // storage blocked or a damaged value: nothing to resume
  }
  return null;
}

function writePending(id: string | null): void {
  try {
    if (id) sessionStorage.setItem(PENDING_RESTORE_KEY, JSON.stringify({ id, since: Date.now() }));
    else sessionStorage.removeItem(PENDING_RESTORE_KEY);
  } catch {
    // storage blocked: the overlay still works until the page reloads
  }
}
