/** Pure helpers behind the dependency-free SVG charts, kept apart so they can be tested without a browser. */

/** A round top for the value axis (1, 2, 2.5 or 5 times a power of ten) at or above `max`, never zero. */
export function niceMax(max: number): number {
  if (!Number.isFinite(max) || max <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * power >= max) ?? 10;
  return step * power;
}

/** The x of point `index` of `count` across `width` (one point sits in the middle). */
export function xAt(index: number, count: number, width: number): number {
  return count <= 1 ? width / 2 : (index * width) / (count - 1);
}

/** The y of `value` on a `height` tall axis topped at `max` (SVG y grows downwards). */
export function yAt(value: number, max: number, height: number): number {
  return height - (Math.max(0, value) / (max || 1)) * height;
}

/** The polyline through the values, as an SVG path; empty for no values. */
export function linePath(values: readonly number[], width: number, height: number, max = niceMax(Math.max(0, ...values))): string {
  return values.map((v, i) => `${i ? 'L' : 'M'}${round(xAt(i, values.length, width))},${round(yAt(v, max, height))}`).join(' ');
}

/** The same line closed down to the axis, for a filled area under it. */
export function areaPath(values: readonly number[], width: number, height: number, max = niceMax(Math.max(0, ...values))): string {
  if (!values.length) return '';
  const last = round(xAt(values.length - 1, values.length, width));
  const first = round(xAt(0, values.length, width));
  return `${linePath(values, width, height, max)} L${last},${height} L${first},${height} Z`;
}

export interface Arc {
  readonly path: string;
  readonly fraction: number;
}

/** Donut slices for the values, clockwise from the top; zero values get an empty path so indices still match. */
export function donutArcs(values: readonly number[], radius: number, thickness: number, center = radius): Arc[] {
  const total = values.reduce((sum, v) => sum + Math.max(0, v), 0);
  let start = 0;
  return values.map((value) => {
    const fraction = total ? Math.max(0, value) / total : 0;
    const path = fraction ? arc(center, radius, thickness, start, Math.min(start + fraction, 0.99999)) : '';
    start += fraction;
    return { path, fraction };
  });
}

function arc(c: number, r: number, t: number, from: number, to: number): string {
  const inner = r - t;
  const point = (radius: number, at: number) => {
    const angle = at * 2 * Math.PI - Math.PI / 2;
    return `${round(c + radius * Math.cos(angle))},${round(c + radius * Math.sin(angle))}`;
  };
  const large = to - from > 0.5 ? 1 : 0;
  return `M${point(r, from)} A${r},${r} 0 ${large} 1 ${point(r, to)} L${point(inner, to)} A${inner},${inner} 0 ${large} 0 ${point(inner, from)} Z`;
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
