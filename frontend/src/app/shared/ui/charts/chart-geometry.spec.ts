import { areaPath, donutArcs, linePath, niceMax, xAt, yAt } from './chart-geometry';

describe('chart geometry', () => {
  it('rounds the axis top up to a readable number and never to zero', () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(-5)).toBe(1);
    expect(niceMax(7)).toBe(10);
    expect(niceMax(13)).toBe(20);
    expect(niceMax(240)).toBe(250);
    expect(niceMax(4100)).toBe(5000);
  });

  it('places points across the width and values up the height', () => {
    expect(xAt(0, 3, 100)).toBe(0);
    expect(xAt(2, 3, 100)).toBe(100);
    expect(xAt(0, 1, 100)).toBe(50);
    expect(yAt(0, 10, 200)).toBe(200);
    expect(yAt(10, 10, 200)).toBe(0);
    expect(yAt(-3, 10, 200)).toBe(200);
  });

  it('draws a line and a closed area, and nothing for no values', () => {
    expect(linePath([0, 10], 100, 50, 10)).toBe('M0,50 L100,0');
    expect(areaPath([0, 10], 100, 50, 10)).toBe('M0,50 L100,0 L100,50 L0,50 Z');
    expect(linePath([], 100, 50)).toBe('');
    expect(areaPath([], 100, 50)).toBe('');
  });

  it('splits a donut by share and leaves empty slices out', () => {
    const arcs = donutArcs([1, 0, 3], 60, 18);

    expect(arcs.map((a) => a.fraction)).toEqual([0.25, 0, 0.75]);
    expect(arcs[1].path).toBe('');
    expect(arcs[0].path.startsWith('M')).toBe(true);
    expect(donutArcs([0, 0], 60, 18).every((a) => a.path === '' && a.fraction === 0)).toBe(true);
  });
});
