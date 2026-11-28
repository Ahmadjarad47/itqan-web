import { countDifference } from './stock-count';

describe('countDifference', () => {
  it('reports a surplus when more was counted than the system holds', () => {
    expect(countDifference(10, 12.5)).toEqual({ difference: 2.5, outcome: 'surplus' });
  });

  it('reports a shortage when less was counted', () => {
    expect(countDifference(10, 4)).toEqual({ difference: -6, outcome: 'shortage' });
  });

  it('reports no difference when equal, which the server refuses to post', () => {
    expect(countDifference(7, 7)).toEqual({ difference: 0, outcome: 'none' });
  });

  it('ignores binary rounding noise', () => {
    expect(countDifference(0.1 + 0.2, 0.3).outcome).toBe('none');
  });

  it('counts a place the system holds nothing at as a surplus', () => {
    expect(countDifference(0, 3)).toEqual({ difference: 3, outcome: 'surplus' });
  });
});
