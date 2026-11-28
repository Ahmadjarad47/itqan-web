import { nextExpanded, retainExpanded } from './expansion';

describe('retainExpanded', () => {
  it('keeps the open nodes that still exist and drops the removed ones', () => {
    const result = retainExpanded(new Set(['a', 'b', 'c']), (id) => id !== 'b');
    expect([...result]).toEqual(['a', 'c']);
  });

  it('returns the very same set when nothing was removed', () => {
    const previous = new Set(['a', 'b']);
    expect(retainExpanded(previous, () => true)).toBe(previous);
  });
});

describe('nextExpanded', () => {
  const defaults = () => new Set(['root']);

  it('starts from the default for a first value', () => {
    expect([...nextExpanded('p1', undefined, () => true, defaults)]).toEqual(['root']);
  });

  it('keeps what the user opened when the data changes under the same root', () => {
    const previous = { root: 'p1', expanded: new Set(['root', 'x', 'y']) as ReadonlySet<string> };
    expect([...nextExpanded('p1', previous, (id) => id !== 'y', defaults)]).toEqual(['root', 'x']);
  });

  it('goes back to the default when the root changes', () => {
    const previous = { root: 'p1', expanded: new Set(['root', 'x']) as ReadonlySet<string> };
    expect([...nextExpanded('p2', previous, () => true, defaults)]).toEqual(['root']);
  });
});
