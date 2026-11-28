/** Whether changes are actually reaching durable storage. */
export abstract class StorageHealth {
  /**
   * Writes what is pending, retries what failed earlier, then reports whether everything is saved.
   * It has side effects: call it from actions, never from a `computed` or a template.
   */
  abstract isSaving(): boolean;
}
