import { Signal } from '@angular/core';
import { Me } from '../models/session';

/** Port to the server's sign-in, session renewal and password change. */
export abstract class AuthGateway {
  /** Counts the times the server ended the session by itself (renewal refused). */
  abstract readonly expiredCount: Signal<number>;

  abstract login(email: string, password: string): Promise<void>;
  /** Tries to resume a session from the renewal cookie; false when there is none. */
  abstract restore(): Promise<boolean>;
  abstract logout(): Promise<void>;
  abstract me(): Promise<Me>;
  abstract changePassword(currentPassword: string, newPassword: string): Promise<void>;
}
