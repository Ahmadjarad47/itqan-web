/** Whether changes are actually reaching durable storage. */
export abstract class StorageHealth {
  /** Writes what is pending, retries what failed earlier, then reports whether everything is saved. */
  abstract isSaving(): boolean;
}
