import { Entity } from '@domain/models';
import {
  clearLocalStorageData,
  flushPendingWrites,
  LocalStorageHealth,
  LocalStorageRepository,
  STORAGE_NAMESPACE,
  storageIssues,
  writesBlockedUntilReload,
} from './local-storage.repository';

const KEY = `${STORAGE_NAMESPACE}rows`;
const seed = async (): Promise<Entity[]> => [{ id: 'seed' }];
const backups = () => Object.keys(localStorage).filter((key) => key.startsWith(`${KEY}.corrupt-`));
const failWrites = () =>
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });

describe('LocalStorageRepository: unreadable or unwritable storage', () => {
  beforeEach(() => {
    clearLocalStorageData();
    storageIssues.set([]);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('reports not saving, then retries the failed write and recovers', async () => {
    const health = new LocalStorageHealth();
    const repository = new LocalStorageRepository('rows', seed);
    await repository.getAll();
    flushPendingWrites();
    const failing = failWrites();
    await repository.save({ id: 'mine' });
    expect(health.isSaving()).toBe(false);
    failing.mockRestore();
    expect(health.isSaving()).toBe(true);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual([{ id: 'seed' }, { id: 'mine' }]);
    expect(storageIssues()).toEqual([]);
  });

  it('says when retrying cannot help because the original could not be copied aside', async () => {
    localStorage.setItem(KEY, '[{"id":"mine"');
    const failing = failWrites();
    await new LocalStorageRepository('rows', seed).getAll();
    failing.mockRestore();
    expect(new LocalStorageHealth().isSaving()).toBe(false);
    expect(writesBlockedUntilReload()).toBe(true);
    expect(localStorage.getItem(KEY)).toBe('[{"id":"mine"');
  });

  it('keeps the copy of unreadable data when the demo data is reset', async () => {
    localStorage.setItem(KEY, '[{"id":"mine"');
    await new LocalStorageRepository('rows', seed).getAll();
    flushPendingWrites();
    clearLocalStorageData();
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(backups()).toHaveLength(1);
  });

  it.each(['[{"id":"mine"', '{"id":"mine"}'])('keeps a copy of unreadable data %s before replacing it', async (raw) => {
    localStorage.setItem(KEY, raw);
    await new LocalStorageRepository('rows', seed).getAll();
    flushPendingWrites();
    expect(backups().map((key) => localStorage.getItem(key))).toEqual([raw]);
    expect(storageIssues()).toEqual([{ kind: 'corrupt', collection: 'rows' }]);
  });

  it('never overwrites unreadable data it could not back up', async () => {
    localStorage.setItem(KEY, '{broken');
    const spy = failWrites();
    const repository = new LocalStorageRepository('rows', seed);
    await repository.getAll();
    spy.mockRestore();
    await repository.save({ id: 'new' });
    flushPendingWrites();
    expect(localStorage.getItem(KEY)).toBe('{broken');
  });

  it('reports a failed write and clears the report once a write succeeds', async () => {
    const repository = new LocalStorageRepository('rows', seed);
    await repository.getAll();
    flushPendingWrites();
    const spy = failWrites();
    await repository.save({ id: 'a' });
    flushPendingWrites();
    expect(storageIssues()).toEqual([{ kind: 'write', collection: 'rows' }]);
    spy.mockRestore();
    await repository.save({ id: 'b' });
    flushPendingWrites();
    expect(storageIssues()).toEqual([]);
  });
});
