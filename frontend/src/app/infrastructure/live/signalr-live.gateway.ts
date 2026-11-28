import { inject, Injectable } from '@angular/core';
import { HubConnection, HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr';
import { LiveGateway, LiveMessage } from '@domain/ports/live.gateway';
import { HttpAuthGateway } from '../http/http-auth.gateway';

/** SignalR connection to `/hubs/live` (WebSocket, falling back to the other transports). */
@Injectable({ providedIn: 'root' })
export class SignalRLiveGateway extends LiveGateway {
  private readonly auth = inject(HttpAuthGateway);
  private connection: HubConnection | null = null;

  async connect(onChange: (message: LiveMessage) => void, onResync: () => void): Promise<void> {
    if (this.connection && this.connection.state !== HubConnectionState.Disconnected) return;
    const connection = new HubConnectionBuilder()
      .withUrl('/hubs/live', { accessTokenFactory: () => this.auth.accessToken() ?? '' })
      .withAutomaticReconnect()
      // A start that is cut short by leaving the page is normal and not worth a console error; failures to connect are handled below.
      .configureLogging(LogLevel.Critical)
      .build();
    connection.on('changed', (message: LiveMessage) => onChange(message));
    connection.onreconnected(() => onResync());
    this.connection = connection;
    try {
      await connection.start();
    } catch {
      // The screens keep working from what they loaded; the next sign-in or reload connects again.
      this.connection = null;
    }
  }

  async disconnect(): Promise<void> {
    const connection = this.connection;
    this.connection = null;
    if (connection) await connection.stop().catch(() => undefined);
  }
}
