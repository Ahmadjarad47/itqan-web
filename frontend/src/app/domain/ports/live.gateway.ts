/** A small «this changed» signal: which area, which kind of record, which one and what happened. The data itself is read again. */
export interface LiveMessage {
  readonly topic: string;
  /** `bom-node`, `supplier`, `purchase`, `material`, `task`, `task-message`, `attachment`, ... */
  readonly entity: string;
  readonly id: string;
  readonly action: 'created' | 'updated' | 'deleted';
}

/** Port to the live channel: the server tells connected clients what changed after each save. */
export abstract class LiveGateway {
  /** Connects and starts listening. `onResync` runs after a lost connection came back (changes may have been missed). */
  abstract connect(onChange: (message: LiveMessage) => void, onResync: () => void): Promise<void>;
  abstract disconnect(): Promise<void>;
}
