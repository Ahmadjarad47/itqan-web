import { pageNumbers } from './pager';

describe('pageNumbers', () => {
  it('lists every page when there are few', () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
    expect(pageNumbers(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('keeps the first and last pages and the ones around the current page, with gaps between', () => {
    expect(pageNumbers(10, 40)).toEqual([1, null, 8, 9, 10, 11, 12, null, 40]);
    expect(pageNumbers(1, 40)).toEqual([1, 2, 3, 4, 5, null, 40]);
    expect(pageNumbers(40, 40)).toEqual([1, null, 36, 37, 38, 39, 40]);
  });

  it('shows the page itself instead of a gap that would hide only one', () => {
    expect(pageNumbers(5, 40)).toEqual([1, 2, 3, 4, 5, 6, 7, null, 40]);
    expect(pageNumbers(36, 40)).toEqual([1, null, 34, 35, 36, 37, 38, 39, 40]);
  });
});
