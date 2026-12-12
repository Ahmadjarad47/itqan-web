import { inflateSync } from 'three/examples/jsm/libs/fflate.module.js';

/*
 * Best-effort reader for draw.io / diagrams.net files (mxGraph XML).
 *
 * Pure: turns the XML into a plain data model (absolute coordinates, ready-made SVG path strings, plain-text
 * labels). Nothing here touches Angular or the network, and no label is ever treated as HTML to render.
 */

export interface DrawioPoint {
  x: number;
  y: number;
}

export interface DrawioRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DrawioLabel {
  text: string;
  /** Box the text is laid out in (before `transform`). */
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  color: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  align: 'left' | 'center' | 'right';
  valign: 'top' | 'middle' | 'bottom';
  /** The text is mostly Arabic/Hebrew. */
  rtl: boolean;
  background: string | null;
  /** SVG transform (for vertical swimlane headers), or null. */
  transform: string | null;
}

export type DrawioShapeKind =
  | 'rect'
  | 'ellipse'
  | 'rhombus'
  | 'cylinder'
  | 'text'
  | 'swimlane'
  | 'triangle'
  | 'hexagon'
  | 'parallelogram'
  | 'image'
  | 'placeholder'
  | 'group';

export interface DrawioShape {
  id: string;
  kind: DrawioShapeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  /** SVG path of the body (filled with `fill`, stroked with `stroke`); null = nothing to draw. */
  outline: string | null;
  /** Swimlane header band. */
  header: { d: string; fill: string } | null;
  /** Extra stroke-only path (cylinder lip, placeholder cross). */
  detail: string | null;
  fill: string;
  stroke: string;
  strokeWidth: number;
  dash: string | null;
  opacity: number;
  /** A `data:image/...` URI, or null. */
  image: string | null;
  label: DrawioLabel | null;
}

export interface DrawioArrow {
  d: string;
  /** Resolved fill colour or 'none'. */
  fill: string;
}

export interface DrawioEdge {
  id: string;
  /** SVG path of the line (already shortened under hollow arrow heads). */
  d: string;
  points: DrawioPoint[];
  stroke: string;
  strokeWidth: number;
  dash: string | null;
  opacity: number;
  arrows: DrawioArrow[];
  labels: DrawioLabel[];
}

export interface DrawioPage {
  name: string;
  background: string | null;
  bounds: DrawioRect;
  shapes: DrawioShape[];
  edges: DrawioEdge[];
}

// ---------------------------------------------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------------------------------------------

const MAX_CELLS = 20000;

/** Parses a `.drawio` file. Pages that cannot be read are skipped; an unreadable file gives `[]`. */
export function parseDrawio(xml: string): DrawioPage[] {
  const doc = parseXml(xml);
  if (!doc) return [];
  const root = doc.documentElement;
  const rootName = localName(root);
  const pages: DrawioPage[] = [];

  if (rootName === 'mxgraphmodel') {
    const page = safeBuildPage(root, '');
    if (page) pages.push(page);
    return pages;
  }
  if (rootName !== 'mxfile') return [];

  let index = 0;
  for (const diagram of childElements(root).filter((el) => localName(el) === 'diagram')) {
    index++;
    const name = diagram.getAttribute('name') || `Page-${index}`;
    let model = childElements(diagram).find((el) => localName(el) === 'mxgraphmodel') ?? null;
    if (!model) {
      const text = (diagram.textContent ?? '').trim();
      if (!text) continue;
      const modelXml = decodeDiagramText(text);
      const modelDoc = modelXml ? parseXml(modelXml) : null;
      if (modelDoc && localName(modelDoc.documentElement) === 'mxgraphmodel') model = modelDoc.documentElement;
    }
    if (!model) continue;
    const page = safeBuildPage(model, name);
    if (page) pages.push(page);
  }
  return pages;
}

function safeBuildPage(model: Element, name: string): DrawioPage | null {
  try {
    return buildPage(model, name);
  } catch {
    return null;
  }
}

function parseXml(xml: string): Document | null {
  try {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) return null;
    return doc;
  } catch {
    return null;
  }
}

/** base64 -> raw inflate -> decodeURIComponent -> XML. Also accepts plain or percent-encoded XML. */
export function decodeDiagramText(text: string): string | null {
  const trimmed = text.trim();
  try {
    if (trimmed.startsWith('<')) return trimmed;
    if (trimmed.startsWith('%3C') || trimmed.startsWith('%3c')) return decodeURIComponent(trimmed);
    const bin = atob(trimmed.replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const raw = new TextDecoder().decode(inflateSync(bytes));
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Style helpers
// ---------------------------------------------------------------------------------------------------------------

export interface DrawioStyle {
  /** Tokens without `=`; the first one is the shape/style name (`text`, `rhombus`, ...). */
  names: string[];
  map: Record<string, string>;
}

export function parseStyle(style: string | null | undefined): DrawioStyle {
  const names: string[] = [];
  const map: Record<string, string> = Object.create(null);
  for (const token of (style ?? '').split(';')) {
    const t = token.trim();
    if (!t) continue;
    const eq = t.indexOf('=');
    if (eq < 0) names.push(t);
    else map[t.slice(0, eq)] = t.slice(eq + 1);
  }
  return { names, map };
}

function num(style: DrawioStyle, key: string, def: number): number {
  const v = style.map[key];
  if (v === undefined) return def;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : def;
}

function has(style: DrawioStyle, key: string): boolean {
  return style.map[key] !== undefined;
}

function on(style: DrawioStyle, key: string): boolean {
  return style.map[key] === '1';
}

/** Returns a safe SVG colour ('#rrggbb', a plain colour name or 'none'). */
function color(value: string | undefined, def: string): string {
  if (value === undefined) return def;
  const v = value.trim();
  const lower = v.toLowerCase();
  if (lower === 'none') return 'none';
  if (lower === 'default' || lower === 'inherit' || lower === '') return def;
  const hex = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-f])/i.exec(v);
  if (hex) return hex[0];
  if (/^[a-z]+$/i.test(v)) return v;
  return def;
}

/** Only embedded raster/SVG pictures are allowed; anything that would be fetched is refused. */
function safeImage(value: string | undefined): string | null {
  if (!value) return null;
  const m = /^data:image\/(png|jpe?g|gif|webp|bmp|svg\+xml)(;base64)?,([A-Za-z0-9+/=%._~-]+)$/i.exec(value.trim());
  if (!m) return null;
  const type = m[1];
  const payload = m[3];
  // draw.io writes `data:image/png,AAAA` (the `;base64` is dropped because `;` separates style keys).
  const isBase64 = !!m[2] || /^[A-Za-z0-9+/]+=*$/.test(payload);
  return `data:image/${type}${isBase64 ? ';base64' : ''},${payload}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------------------------------------------

interface RichText {
  text: string;
  fontSize?: number;
  bold?: boolean;
  color?: string;
  rtl?: boolean;
}

const BLOCK_TAGS = new Set([
  'div', 'p', 'li', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'tr', 'table', 'pre', 'blockquote', 'section', 'article',
]);

/** HTML label -> plain text with line breaks. Parsed into an inert document; nothing is inserted anywhere. */
export function htmlToText(html: string): string {
  return htmlToRich(html).text;
}

function htmlToRich(html: string): RichText {
  let body: HTMLElement;
  try {
    body = new DOMParser().parseFromString(html, 'text/html').body;
  } catch {
    return { text: html.replace(/<[^>]*>/g, '').trim() };
  }
  let out = '';
  const ensureNewline = () => {
    if (out && !out.endsWith('\n')) out += '\n';
  };
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      out += (node.nodeValue ?? '').replace(/[ \t\r\n]+/g, ' ');
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    if (tag === 'script' || tag === 'style') return;
    if (tag === 'br') {
      out += '\n';
      return;
    }
    const block = BLOCK_TAGS.has(tag);
    if (block) ensureNewline();
    if (tag === 'li') out += '• ';
    for (const child of Array.from(el.childNodes)) walk(child);
    if (block) ensureNewline();
  };
  for (const child of Array.from(body.childNodes)) walk(child);
  const text = out
    .split('\n')
    .map((line) => line.replace(/^[ \t]+|[ \t]+$/g, ''))
    .join('\n')
    .replace(/^\n+|\n+$/g, '');

  const rich: RichText = { text };
  const squash = (s: string | null) => (s ?? '').replace(/\s+/g, '');
  const whole = squash(text.replace(/•/g, ''));
  for (const el of Array.from(body.querySelectorAll('*'))) {
    const attr = el.getAttribute('style') ?? '';
    if (el.getAttribute('dir') === 'rtl') rich.rtl = true;
    if (!whole || squash(el.textContent).replace(/•/g, '') !== whole) continue;
    const tag = el.tagName.toLowerCase();
    if (rich.fontSize === undefined) {
      const m = /font-size:\s*([\d.]+)px/i.exec(attr);
      if (m) rich.fontSize = parseFloat(m[1]);
    }
    if (rich.bold === undefined && (tag === 'b' || tag === 'strong' || /font-weight:\s*(bold|[6-9]00)/i.test(attr))) {
      rich.bold = true;
    }
    if (rich.color === undefined) {
      const m = /(?:^|;)\s*color:\s*([^;]+)/i.exec(attr);
      const c = color(m ? m[1] : tag === 'font' ? (el.getAttribute('color') ?? undefined) : undefined, '');
      if (c && c !== 'none') rich.color = c;
    }
  }
  return rich;
}

const ARABIC = /[֐-ࣿיִ-﷿ﹰ-﻿]/g;
const LATIN = /[A-Za-z]/g;

export function isRtlText(text: string): boolean {
  const rtl = text.match(ARABIC)?.length ?? 0;
  if (!rtl) return false;
  return rtl >= (text.match(LATIN)?.length ?? 0);
}

function readRich(value: string, style: DrawioStyle): RichText {
  if (on(style, 'html')) return htmlToRich(value);
  return { text: value.replace(/\r/g, '').trim() };
}

function makeLabel(
  value: string,
  style: DrawioStyle,
  box: DrawioRect,
  defaults: { fontSize: number; align: DrawioLabel['align']; valign: DrawioLabel['valign']; background?: string | null },
): DrawioLabel | null {
  const rich = readRich(value, style);
  if (!rich.text) return null;
  const fontStyle = num(style, 'fontStyle', 0);
  const align = style.map['align'];
  const valign = style.map['verticalAlign'];
  const bg = style.map['labelBackgroundColor'];
  const background = bg !== undefined ? color(bg, 'none') : (defaults.background ?? 'none');
  return {
    text: rich.text,
    x: box.x,
    y: box.y,
    width: Math.max(box.width, 1),
    height: Math.max(box.height, 1),
    // inline HTML styling (e.g. <b style="font-size:24px">) wins over the cell style, as in draw.io
    fontSize: rich.fontSize ?? num(style, 'fontSize', defaults.fontSize),
    color: rich.color ?? color(style.map['fontColor'], '#000000'),
    bold: !!(fontStyle & 1) || !!rich.bold,
    italic: !!(fontStyle & 2),
    underline: !!(fontStyle & 4),
    align: align === 'left' || align === 'right' || align === 'center' ? align : defaults.align,
    valign: valign === 'top' || valign === 'bottom' || valign === 'middle' ? valign : defaults.valign,
    rtl: isRtlText(rich.text) || (!!rich.rtl && !/[A-Za-z]/.test(rich.text)),
    background: background === 'none' ? null : background,
    transform: null,
  };
}

/** Rough text size for labels that have no box of their own (edge labels). */
function estimateTextBox(text: string, fontSize: number): { width: number; height: number } {
  const maxWidth = 220;
  const charWidth = fontSize * 0.58;
  const lines = text.split('\n');
  const longest = Math.max(...lines.map((l) => l.length));
  const width = Math.min(maxWidth, longest * charWidth) + 14;
  const perLine = Math.max(1, Math.floor((width - 8) / charWidth));
  const count = lines.reduce((n, l) => n + Math.max(1, Math.ceil(l.length / perLine)), 0);
  return { width, height: count * fontSize * 1.3 + 4 };
}

// ---------------------------------------------------------------------------------------------------------------
// Cells
// ---------------------------------------------------------------------------------------------------------------

interface Geo {
  x: number;
  y: number;
  width: number;
  height: number;
  relative: boolean;
  points: DrawioPoint[];
  sourcePoint: DrawioPoint | null;
  targetPoint: DrawioPoint | null;
  offset: DrawioPoint | null;
}

interface Cell {
  id: string;
  parent: string;
  vertex: boolean;
  edge: boolean;
  source: string;
  target: string;
  value: string;
  style: DrawioStyle;
  geo: Geo | null;
  visible: boolean;
}

function localName(el: Element): string {
  return (el.localName || el.tagName).toLowerCase();
}

function childElements(el: Element): Element[] {
  return Array.from(el.childNodes).filter((n): n is Element => n.nodeType === 1);
}

function attrNum(el: Element, name: string, def = 0): number {
  const n = parseFloat(el.getAttribute(name) ?? '');
  return Number.isFinite(n) ? n : def;
}

function readPoint(el: Element): DrawioPoint {
  return { x: attrNum(el, 'x'), y: attrNum(el, 'y') };
}

function readGeo(cellEl: Element): Geo | null {
  const g = childElements(cellEl).find((el) => localName(el) === 'mxgeometry');
  if (!g) return null;
  const geo: Geo = {
    x: attrNum(g, 'x'),
    y: attrNum(g, 'y'),
    width: attrNum(g, 'width'),
    height: attrNum(g, 'height'),
    relative: g.getAttribute('relative') === '1',
    points: [],
    sourcePoint: null,
    targetPoint: null,
    offset: null,
  };
  for (const child of childElements(g)) {
    const as = child.getAttribute('as');
    if (localName(child) === 'array' && as === 'points') {
      for (const p of childElements(child)) if (localName(p) === 'mxpoint') geo.points.push(readPoint(p));
    } else if (localName(child) === 'mxpoint') {
      if (as === 'sourcePoint') geo.sourcePoint = readPoint(child);
      else if (as === 'targetPoint') geo.targetPoint = readPoint(child);
      else if (as === 'offset') geo.offset = readPoint(child);
    }
  }
  return geo;
}

function readCells(model: Element): Cell[] {
  const root = childElements(model).find((el) => localName(el) === 'root');
  if (!root) return [];
  const cells: Cell[] = [];
  for (const el of childElements(root)) {
    if (cells.length >= MAX_CELLS) break;
    const name = localName(el);
    let wrapper: Element | null = null;
    let cellEl: Element | null = null;
    if (name === 'mxcell') cellEl = el;
    else if (name === 'userobject' || name === 'object') {
      wrapper = el;
      cellEl = childElements(el).find((c) => localName(c) === 'mxcell') ?? null;
    }
    if (!cellEl) continue;
    const id = (wrapper ?? cellEl).getAttribute('id') ?? cellEl.getAttribute('id');
    if (!id) continue;
    const value = wrapper ? (wrapper.getAttribute('label') ?? '') : (cellEl.getAttribute('value') ?? '');
    cells.push({
      id,
      parent: cellEl.getAttribute('parent') ?? '',
      vertex: cellEl.getAttribute('vertex') === '1',
      edge: cellEl.getAttribute('edge') === '1',
      source: cellEl.getAttribute('source') ?? '',
      target: cellEl.getAttribute('target') ?? '',
      value,
      style: parseStyle(cellEl.getAttribute('style')),
      geo: readGeo(cellEl),
      visible: cellEl.getAttribute('visible') !== '0' && wrapper?.getAttribute('visible') !== '0',
    });
  }
  return cells;
}

// ---------------------------------------------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------------------------------------------

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Side = 'left' | 'right' | 'top' | 'bottom';

interface Terminal {
  box: Box;
  kind: DrawioShapeKind;
}

const f = (n: number) => String(Math.round(n * 100) / 100);

function rectPath(x: number, y: number, w: number, h: number, r = 0): string {
  if (r <= 0) return `M${f(x)} ${f(y)}H${f(x + w)}V${f(y + h)}H${f(x)}Z`;
  r = Math.min(r, w / 2, h / 2);
  return (
    `M${f(x + r)} ${f(y)}H${f(x + w - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + w)} ${f(y + r)}` +
    `V${f(y + h - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + w - r)} ${f(y + h)}` +
    `H${f(x + r)}A${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y + h - r)}` +
    `V${f(y + r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + r)} ${f(y)}Z`
  );
}

function ellipsePath(x: number, y: number, w: number, h: number): string {
  const rx = w / 2;
  const ry = h / 2;
  return `M${f(x)} ${f(y + ry)}A${f(rx)} ${f(ry)} 0 1 1 ${f(x + w)} ${f(y + ry)}A${f(rx)} ${f(ry)} 0 1 1 ${f(x)} ${f(y + ry)}Z`;
}

function polygonPath(points: DrawioPoint[]): string {
  return points.map((p, i) => `${i ? 'L' : 'M'}${f(p.x)} ${f(p.y)}`).join('') + 'Z';
}

function dist(a: DrawioPoint, b: DrawioPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function center(b: Box): DrawioPoint {
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

/** Where the line from the centre of the shape towards `toward` leaves the shape. */
function boundaryPoint(t: Terminal, toward: DrawioPoint): DrawioPoint {
  const c = center(t.box);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  if (dx === 0 && dy === 0) return c;
  const hw = t.box.w / 2 || 0.001;
  const hh = t.box.h / 2 || 0.001;
  let k: number;
  if (t.kind === 'ellipse') k = 1 / Math.sqrt((dx / hw) ** 2 + (dy / hh) ** 2);
  else if (t.kind === 'rhombus') k = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
  else k = 1 / Math.max(Math.abs(dx) / hw, Math.abs(dy) / hh);
  return { x: c.x + dx * k, y: c.y + dy * k };
}

function sideMid(b: Box, side: Side): DrawioPoint {
  switch (side) {
    case 'left':
      return { x: b.x, y: b.y + b.h / 2 };
    case 'right':
      return { x: b.x + b.w, y: b.y + b.h / 2 };
    case 'top':
      return { x: b.x + b.w / 2, y: b.y };
    default:
      return { x: b.x + b.w / 2, y: b.y + b.h };
  }
}

/** exitX/exitY (or entryX/entryY) as an absolute point and the side it lies on. */
function fixedPort(
  t: Terminal,
  style: DrawioStyle,
  prefix: 'exit' | 'entry',
): { point: DrawioPoint; side: Side | null } | null {
  const { box } = t;
  if (!has(style, `${prefix}X`) && !has(style, `${prefix}Y`)) return null;
  const px = num(style, `${prefix}X`, 0.5);
  const py = num(style, `${prefix}Y`, 0.5);
  const point = {
    x: box.x + px * box.w + num(style, `${prefix}Dx`, 0),
    y: box.y + py * box.h + num(style, `${prefix}Dy`, 0),
  };
  let side: Side | null = null;
  if (px <= 0) side = 'left';
  else if (px >= 1) side = 'right';
  else if (py <= 0) side = 'top';
  else if (py >= 1) side = 'bottom';
  return { point, side };
}

const isHoriz = (s: Side) => s === 'left' || s === 'right';
const normal = (s: Side): DrawioPoint =>
  s === 'left' ? { x: -1, y: 0 } : s === 'right' ? { x: 1, y: 0 } : s === 'top' ? { x: 0, y: -1 } : { x: 0, y: 1 };

const transposeSide = (s: Side): Side => (s === 'left' ? 'top' : s === 'right' ? 'bottom' : s === 'top' ? 'left' : 'right');
const transposePoint = (p: DrawioPoint): DrawioPoint => ({ x: p.y, y: p.x });

const STUB = 20;

/** Right-angle route from `s` leaving through `sd` to `e` entered through `td` (both sides are outward normals). */
function orthoRoute(s: DrawioPoint, sd: Side, e: DrawioPoint, td: Side): DrawioPoint[] {
  if (!isHoriz(sd)) {
    return orthoRoute(transposePoint(s), transposeSide(sd), transposePoint(e), transposeSide(td)).map(transposePoint);
  }
  const ds = normal(sd).x;
  const de = normal(td).x;
  if (isHoriz(td)) {
    const facing = sd !== td && (sd === 'right' ? e.x >= s.x : e.x <= s.x);
    if (facing) {
      if (Math.abs(s.y - e.y) < 0.5) return [s, e];
      const mx = (s.x + e.x) / 2;
      return [s, { x: mx, y: s.y }, { x: mx, y: e.y }, e];
    }
    if (sd === td) {
      const mx = ds > 0 ? Math.max(s.x, e.x) + STUB : Math.min(s.x, e.x) - STUB;
      return [s, { x: mx, y: s.y }, { x: mx, y: e.y }, e];
    }
    // Facing away from each other: leave, run alongside, come back in.
    const my = Math.abs(s.y - e.y) < 1 ? s.y - 40 : (s.y + e.y) / 2;
    return [
      s,
      { x: s.x + ds * STUB, y: s.y },
      { x: s.x + ds * STUB, y: my },
      { x: e.x + de * STUB, y: my },
      { x: e.x + de * STUB, y: e.y },
      e,
    ];
  }
  // Leaves horizontally, enters vertically: one corner when the geometry allows it.
  const corner = { x: e.x, y: s.y };
  const okH = ds > 0 ? e.x >= s.x : e.x <= s.x;
  const dyIn = td === 'top' ? 1 : -1;
  const okV = dyIn > 0 ? s.y <= e.y : s.y >= e.y;
  if (okH && okV) return [s, corner, e];
  const ey = e.y - dyIn * STUB;
  return [s, { x: s.x + ds * STUB, y: s.y }, { x: s.x + ds * STUB, y: ey }, { x: e.x, y: ey }, e];
}

/** Insert corners so that consecutive points are joined by horizontal/vertical segments only. */
function orthogonalize(points: DrawioPoint[], startHorizontal: boolean): DrawioPoint[] {
  if (!points.length) return points;
  const out: DrawioPoint[] = [points[0]];
  let horizontal = startHorizontal;
  for (let i = 1; i < points.length; i++) {
    const p = out[out.length - 1];
    const q = points[i];
    if (Math.abs(p.x - q.x) < 0.5) horizontal = false;
    else if (Math.abs(p.y - q.y) < 0.5) horizontal = true;
    else if (horizontal) {
      out.push({ x: q.x, y: p.y });
      horizontal = false;
    } else {
      out.push({ x: p.x, y: q.y });
      horizontal = true;
    }
    out.push(q);
  }
  return out;
}

function simplify(points: DrawioPoint[]): DrawioPoint[] {
  const out: DrawioPoint[] = [];
  for (const p of points) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < 0.01 && Math.abs(last.y - p.y) < 0.01) continue;
    out.push(p);
  }
  // drop collinear middle points
  const res: DrawioPoint[] = [];
  for (let i = 0; i < out.length; i++) {
    const a = res[res.length - 1];
    const b = out[i];
    const c = out[i + 1];
    if (a && c) {
      const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      const dot = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
      if (Math.abs(cross) < 0.01 && dot > 0) continue;
    }
    res.push(b);
  }
  return res;
}

function polylinePath(points: DrawioPoint[], radius: number): string {
  if (points.length < 2) return '';
  let d = `M${f(points[0].x)} ${f(points[0].y)}`;
  for (let i = 1; i < points.length; i++) {
    const cur = points[i];
    const next = points[i + 1];
    if (radius > 0 && next) {
      const prev = points[i - 1];
      const r = Math.min(radius, dist(prev, cur) / 2, dist(cur, next) / 2);
      const a = { x: cur.x + ((prev.x - cur.x) / dist(prev, cur)) * r, y: cur.y + ((prev.y - cur.y) / dist(prev, cur)) * r };
      const b = { x: cur.x + ((next.x - cur.x) / dist(next, cur)) * r, y: cur.y + ((next.y - cur.y) / dist(next, cur)) * r };
      d += `L${f(a.x)} ${f(a.y)}Q${f(cur.x)} ${f(cur.y)} ${f(b.x)} ${f(b.y)}`;
    } else {
      d += `L${f(cur.x)} ${f(cur.y)}`;
    }
  }
  return d;
}

/** Point at fraction `t` (0..1) of the polyline's length plus its unit direction. */
function pointAlong(points: DrawioPoint[], t: number): { p: DrawioPoint; dir: DrawioPoint } {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += dist(points[i - 1], points[i]);
  let target = Math.max(0, Math.min(1, t)) * total;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const len = dist(a, b);
    if (target <= len || i === points.length - 1) {
      const k = len ? Math.min(1, target / len) : 0;
      return {
        p: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k },
        dir: len ? { x: (b.x - a.x) / len, y: (b.y - a.y) / len } : { x: 1, y: 0 },
      };
    }
    target -= len;
  }
  return { p: points[0] ?? { x: 0, y: 0 }, dir: { x: 1, y: 0 } };
}

// ---------------------------------------------------------------------------------------------------------------
// Arrow heads
// ---------------------------------------------------------------------------------------------------------------

/** Shortens the polyline end under hollow heads so the line does not show through them. */
function trimEnd(points: DrawioPoint[], atStart: boolean, by: number): void {
  if (points.length < 2 || by <= 0) return;
  const i = atStart ? 0 : points.length - 1;
  const j = atStart ? 1 : points.length - 2;
  const d = dist(points[i], points[j]);
  if (d <= by + 1) return;
  const k = by / d;
  points[i] = { x: points[i].x + (points[j].x - points[i].x) * k, y: points[i].y + (points[j].y - points[i].y) * k };
}

const HOLLOW_TRIMMED = new Set(['block', 'blockThin', 'classic', 'classicThin', 'diamond', 'diamondThin']);

function arrowGeometry(
  kind: string,
  tip: DrawioPoint,
  from: DrawioPoint,
  size: number,
  filled: boolean,
  stroke: string,
  paper: string,
): DrawioArrow | null {
  if (kind === 'none' || !kind) return null;
  const len0 = dist(tip, from) || 1;
  // u points away from the line end (back along the line), n is the normal.
  const u = { x: (from.x - tip.x) / len0, y: (from.y - tip.y) / len0 };
  const n = { x: -u.y, y: u.x };
  const at = (back: number, side: number): DrawioPoint => ({
    x: tip.x + u.x * back + n.x * side,
    y: tip.y + u.y * back + n.y * side,
  });
  const pt = (p: DrawioPoint) => `${f(p.x)} ${f(p.y)}`;
  const L = size;
  const W = size / 2.6;
  const fillColor = filled ? stroke : paper;
  const ER = size * 0.75;
  const circle = (back: number, r: number) => {
    const c = at(back, 0);
    return `M${f(c.x - r)} ${f(c.y)}A${f(r)} ${f(r)} 0 1 0 ${f(c.x + r)} ${f(c.y)}A${f(r)} ${f(r)} 0 1 0 ${f(c.x - r)} ${f(c.y)}Z`;
  };
  const bar = (back: number) => `M${pt(at(back, -ER))}L${pt(at(back, ER))}`;
  const crow = (back: number) =>
    `M${pt(at(back, 0))}L${pt(at(0, ER))}M${pt(at(back, 0))}L${pt(tip)}M${pt(at(back, 0))}L${pt(at(0, -ER))}`;
  switch (kind) {
    case 'open':
    case 'openThin':
    case 'async':
      return { d: `M${pt(at(L, W))}L${pt(tip)}L${pt(at(L, -W))}`, fill: 'none' };
    case 'oval':
      return { d: circle(L / 2, L / 2), fill: fillColor };
    case 'diamond':
    case 'diamondThin':
      return { d: polygonPath([tip, at(L / 2, W), at(L, 0), at(L / 2, -W)]), fill: fillColor };
    case 'dash':
      return { d: `M${pt(at(L / 2, -W))}L${pt(at(L / 2, W))}`, fill: 'none' };
    case 'ERone':
      return { d: bar(size * 0.8), fill: 'none' };
    case 'ERmandOne':
      return { d: bar(size * 0.6) + bar(size * 1.0), fill: 'none' };
    case 'ERmany':
      return { d: crow(size), fill: 'none' };
    case 'ERoneToMany':
      return { d: crow(size) + bar(size * 1.4), fill: 'none' };
    case 'ERzeroToOne':
      return { d: bar(size * 0.6) + circle(size * 1.4, size * 0.45), fill: paper };
    case 'ERzeroToMany':
      return { d: crow(size) + circle(size * 1.55, size * 0.45), fill: paper };
    case 'classic':
    case 'classicThin':
      return { d: polygonPath([tip, at(L, W), at(L * 0.75, 0), at(L, -W)]), fill: fillColor };
    default: // block, blockThin and anything unknown
      return { d: polygonPath([tip, at(L, W), at(L, -W)]), fill: fillColor };
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Page builder
// ---------------------------------------------------------------------------------------------------------------

const KNOWN_SHAPES = new Set([
  'text', 'swimlane', 'rhombus', 'ellipse', 'triangle', 'hexagon', 'cylinder', 'cylinder2', 'cylinder3', 'group', 'image',
  'parallelogram', 'label',
]);

function shapeName(style: DrawioStyle): string {
  const s = style.map['shape'];
  if (s) return s.toLowerCase();
  const name = style.names.find((n) => KNOWN_SHAPES.has(n.toLowerCase()));
  return name ? name.toLowerCase() : '';
}

function buildPage(model: Element, name: string): DrawioPage {
  const bgAttr = color(model.getAttribute('background') ?? undefined, 'none');
  const background = bgAttr === 'none' ? null : bgAttr;
  const paper = background ?? '#ffffff';

  const cells = readCells(model);
  const byId = new Map<string, Cell>();
  for (const c of cells) if (!byId.has(c.id)) byId.set(c.id, c);

  // Absolute origin of every vertex.
  const absCache = new Map<string, DrawioPoint>();
  const abs = (cell: Cell, depth = 0): DrawioPoint => {
    const cached = absCache.get(cell.id);
    if (cached) return cached;
    let origin = { x: 0, y: 0 };
    if (cell.vertex && cell.geo && !cell.geo.relative) {
      const parent = byId.get(cell.parent);
      const base = parent && parent.vertex && depth < 64 ? abs(parent, depth + 1) : { x: 0, y: 0 };
      origin = { x: base.x + cell.geo.x, y: base.y + cell.geo.y };
    }
    absCache.set(cell.id, origin);
    return origin;
  };
  const visible = (cell: Cell): boolean => {
    let cur: Cell | undefined = cell;
    for (let i = 0; cur && i < 64; i++) {
      if (!cur.visible) return false;
      cur = byId.get(cur.parent);
    }
    return true;
  };

  const shapes: DrawioShape[] = [];
  const terminals = new Map<string, Terminal>();

  // Vertices (edge labels are vertices whose parent is an edge: handled with their edge).
  for (const cell of cells) {
    if (!cell.vertex || !cell.geo || cell.geo.relative || !visible(cell)) continue;
    if (byId.get(cell.parent)?.edge) continue;
    const o = abs(cell);
    const box: Box = { x: o.x, y: o.y, w: cell.geo.width, h: cell.geo.height };
    const shape = buildShape(cell, box, paper);
    shapes.push(shape);
    terminals.set(cell.id, { box, kind: shape.kind });
  }

  // Edge labels held in child cells, by edge id.
  const childLabels = new Map<string, Cell[]>();
  for (const cell of cells) {
    if (!cell.vertex || !visible(cell) || !byId.get(cell.parent)?.edge) continue;
    const list = childLabels.get(cell.parent) ?? [];
    list.push(cell);
    childLabels.set(cell.parent, list);
  }

  const edges: DrawioEdge[] = [];
  for (const cell of cells) {
    if (!cell.edge || !visible(cell)) continue;
    const edge = buildEdge(cell, byId, terminals, abs, childLabels.get(cell.id) ?? [], paper);
    if (edge) edges.push(edge);
  }

  return { name, background, bounds: computeBounds(shapes, edges), shapes, edges };
}

function computeBounds(shapes: DrawioShape[], edges: DrawioEdge[]): DrawioRect {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const add = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  for (const s of shapes) {
    if (s.kind === 'group' && !s.outline) continue;
    add(s.x, s.y);
    add(s.x + s.width, s.y + s.height);
    if (s.label && (s.label.y >= s.y + s.height || s.label.y + s.label.height <= s.y)) {
      add(s.label.x, s.label.y);
      add(s.label.x + s.label.width, s.label.y + s.label.height);
    }
  }
  for (const e of edges) {
    for (const p of e.points) add(p.x, p.y);
    for (const l of e.labels) {
      add(l.x, l.y);
      add(l.x + l.width, l.y + l.height);
    }
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, width: 100, height: 100 };
  const pad = 20;
  return { x: minX - pad, y: minY - pad, width: maxX - minX + pad * 2, height: maxY - minY + pad * 2 };
}

function dashOf(style: DrawioStyle, strokeWidth: number): string | null {
  if (!on(style, 'dashed')) return null;
  const pattern = (style.map['dashPattern'] ?? '3 3')
    .split(/[ ,]+/)
    .map((n) => parseFloat(n))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (!pattern.length) return null;
  const scale = Math.max(strokeWidth, 1);
  return pattern.map((n) => f(n * scale)).join(' ');
}

function buildShape(cell: Cell, box: Box, paper: string): DrawioShape {
  const style = cell.style;
  const name = shapeName(style);
  const isText = name === 'text';
  const strokeWidth = num(style, 'strokeWidth', 1);

  let kind: DrawioShapeKind = 'rect';
  switch (name) {
    case 'text':
      kind = 'text';
      break;
    case 'swimlane':
      kind = 'swimlane';
      break;
    case 'rhombus':
      kind = 'rhombus';
      break;
    case 'ellipse':
      kind = 'ellipse';
      break;
    case 'triangle':
      kind = 'triangle';
      break;
    case 'hexagon':
      kind = 'hexagon';
      break;
    case 'parallelogram':
      kind = 'parallelogram';
      break;
    case 'cylinder':
    case 'cylinder2':
    case 'cylinder3':
      kind = 'cylinder';
      break;
    case 'group':
      kind = 'group';
      break;
    case 'image':
      kind = 'image';
      break;
  }

  const image = kind === 'image' ? safeImage(style.map['image']) : null;
  if (kind === 'image' && !image) kind = 'placeholder';

  let fill = color(style.map['fillColor'], isText || kind === 'group' ? 'none' : '#ffffff');
  let stroke = color(style.map['strokeColor'], isText || kind === 'group' ? 'none' : '#000000');
  if (kind === 'image') {
    fill = 'none';
    stroke = 'none';
  }
  if (kind === 'placeholder') {
    fill = color(style.map['fillColor'], '#f3f3f3');
    stroke = color(style.map['strokeColor'], '#999999');
  }

  const { x, y, w, h } = box;
  let outline: string | null = null;
  let header: DrawioShape['header'] = null;
  let detail: string | null = null;
  let textBox: DrawioRect = { x, y, width: w, height: h };
  let rotate = false;

  const rounded = on(style, 'rounded');
  const arcSize = num(style, 'arcSize', 15);
  const radius = rounded ? (on(style, 'absoluteArcSize') ? arcSize : (Math.min(w, h) * arcSize) / 100) : 0;

  switch (kind) {
    case 'rect':
    case 'text':
      outline = rectPath(x, y, w, h, radius);
      break;
    case 'placeholder':
      outline = rectPath(x, y, w, h);
      detail = `M${f(x)} ${f(y)}L${f(x + w)} ${f(y + h)}M${f(x + w)} ${f(y)}L${f(x)} ${f(y + h)}`;
      break;
    case 'ellipse':
      outline = ellipsePath(x, y, w, h);
      textBox = { x: x + w * 0.1465, y: y + h * 0.1465, width: w * 0.707, height: h * 0.707 };
      break;
    case 'rhombus':
      outline = polygonPath([
        { x: x + w / 2, y },
        { x: x + w, y: y + h / 2 },
        { x: x + w / 2, y: y + h },
        { x, y: y + h / 2 },
      ]);
      textBox = { x: x + w * 0.25, y: y + h * 0.25, width: w * 0.5, height: h * 0.5 };
      break;
    case 'triangle': {
      const dir = style.map['direction'] ?? 'east';
      const pts =
        dir === 'north'
          ? [{ x: x + w / 2, y }, { x: x + w, y: y + h }, { x, y: y + h }]
          : dir === 'south'
            ? [{ x, y }, { x: x + w, y }, { x: x + w / 2, y: y + h }]
            : dir === 'west'
              ? [{ x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h / 2 }]
              : [{ x, y }, { x: x + w, y: y + h / 2 }, { x, y: y + h }];
      outline = polygonPath(pts);
      textBox = { x: x + w * 0.2, y: y + h * 0.25, width: w * 0.5, height: h * 0.5 };
      break;
    }
    case 'hexagon': {
      const dx = Math.min(w / 2, w * num(style, 'size', 0.25));
      outline = polygonPath([
        { x: x + dx, y },
        { x: x + w - dx, y },
        { x: x + w, y: y + h / 2 },
        { x: x + w - dx, y: y + h },
        { x: x + dx, y: y + h },
        { x, y: y + h / 2 },
      ]);
      textBox = { x: x + dx * 0.6, y, width: w - dx * 1.2, height: h };
      break;
    }
    case 'parallelogram': {
      const dx = Math.min(w / 2, w * num(style, 'size', 0.25));
      outline = polygonPath([
        { x: x + dx, y },
        { x: x + w, y },
        { x: x + w - dx, y: y + h },
        { x, y: y + h },
      ]);
      textBox = { x: x + dx / 2, y, width: w - dx, height: h };
      break;
    }
    case 'cylinder': {
      const ry = Math.max(1, Math.min(num(style, 'size', 15), h / 2));
      const rx = w / 2;
      outline =
        `M${f(x)} ${f(y + ry)}A${f(rx)} ${f(ry)} 0 0 1 ${f(x + w)} ${f(y + ry)}V${f(y + h - ry)}` +
        `A${f(rx)} ${f(ry)} 0 0 1 ${f(x)} ${f(y + h - ry)}Z`;
      detail = `M${f(x)} ${f(y + ry)}A${f(rx)} ${f(ry)} 0 0 0 ${f(x + w)} ${f(y + ry)}`;
      textBox = { x, y: y + ry, width: w, height: Math.max(h - ry * 2, 1) };
      break;
    }
    case 'swimlane': {
      const start = Math.min(num(style, 'startSize', 23), style.map['horizontal'] === '0' ? w : h);
      const vertical = style.map['horizontal'] === '0';
      const body = color(style.map['swimlaneFillColor'], 'none');
      outline = rectPath(x, y, w, h);
      header = {
        d: vertical ? rectPath(x, y, start, h) : rectPath(x, y, w, start),
        fill,
      };
      fill = body;
      if (vertical) {
        textBox = { x: x + start / 2 - h / 2, y: y + h / 2 - start / 2, width: h, height: start };
        rotate = true;
      } else {
        textBox = { x, y, width: w, height: start };
      }
      break;
    }
    case 'group':
      outline = null;
      break;
    case 'image':
      break;
  }

  const labelStyle = style;
  const vPos = style.map['verticalLabelPosition'];
  const hPos = style.map['labelPosition'];
  let defAlign: DrawioLabel['align'] = 'center';
  let defValign: DrawioLabel['valign'] = 'middle';
  if (kind === 'swimlane') {
    // title sits in the header band
  } else if (vPos === 'bottom') {
    textBox = { x: x - 20, y: y + h, width: w + 40, height: 36 };
    defValign = 'top';
  } else if (vPos === 'top') {
    textBox = { x: x - 20, y: y - 36, width: w + 40, height: 36 };
    defValign = 'bottom';
  } else if (hPos === 'left') {
    textBox = { x: x - 120, y, width: 116, height: h };
    defAlign = 'right';
  } else if (hPos === 'right') {
    textBox = { x: x + w + 4, y, width: 116, height: h };
    defAlign = 'left';
  }
  const labelDefaults = { fontSize: 12, align: defAlign, valign: defValign };

  // spacing inside the label box
  const spacing = num(style, 'spacing', 2);
  const padL = spacing + num(style, 'spacingLeft', 0);
  const padR = spacing + num(style, 'spacingRight', 0);
  const padT = spacing + num(style, 'spacingTop', 0);
  const padB = spacing + num(style, 'spacingBottom', 0);
  const padded: DrawioRect = {
    x: textBox.x + padL,
    y: textBox.y + padT,
    width: Math.max(textBox.width - padL - padR, 1),
    height: Math.max(textBox.height - padT - padB, 1),
  };

  const label = kind === 'group' ? null : makeLabel(cell.value, labelStyle, padded, labelDefaults);
  if (label && rotate) {
    const cx = padded.x + padded.width / 2;
    const cy = padded.y + padded.height / 2;
    label.transform = `rotate(-90 ${f(cx)} ${f(cy)})`;
  }

  return {
    id: cell.id,
    kind,
    x,
    y,
    width: w,
    height: h,
    outline,
    header: header ? { d: header.d, fill: header.fill } : null,
    detail,
    fill,
    stroke,
    strokeWidth,
    dash: dashOf(style, strokeWidth),
    opacity: Math.min(1, Math.max(0, num(style, 'opacity', 100) / 100)),
    image,
    label: label && label.background === paper ? { ...label, background: null } : label,
  };
}

function buildEdge(
  cell: Cell,
  byId: Map<string, Cell>,
  terminals: Map<string, Terminal>,
  abs: (c: Cell) => DrawioPoint,
  labelCells: Cell[],
  paper: string,
): DrawioEdge | null {
  const style = cell.style;
  const geo = cell.geo;
  const src = terminals.get(cell.source) ?? null;
  const tgt = terminals.get(cell.target) ?? null;

  // Points of an edge inside a container are relative to that container.
  const parent = byId.get(cell.parent);
  const base = parent && parent.vertex ? abs(parent) : { x: 0, y: 0 };
  const shift = (p: DrawioPoint): DrawioPoint => ({ x: p.x + base.x, y: p.y + base.y });
  const waypoints = (geo?.points ?? []).map(shift);
  const srcPt = geo?.sourcePoint ? shift(geo.sourcePoint) : null;
  const tgtPt = geo?.targetPoint ? shift(geo.targetPoint) : null;
  if (!src && !srcPt) return null;
  if (!tgt && !tgtPt) return null;

  const edgeStyle = (style.map['edgeStyle'] ?? '').toLowerCase();
  const ortho = edgeStyle.includes('orthogonal') || edgeStyle.includes('elbow') || edgeStyle.includes('entityrelation');

  const exit = src ? fixedPort(src, style, 'exit') : null;
  const entry = tgt ? fixedPort(tgt, style, 'entry') : null;

  let pts: DrawioPoint[];
  const orthoEnd = (t: Terminal, toward: DrawioPoint): DrawioPoint => {
    const b = t.box;
    const c = center(b);
    if (toward.y >= b.y && toward.y <= b.y + b.h && (toward.x < b.x || toward.x > b.x + b.w)) {
      return { x: toward.x < c.x ? b.x : b.x + b.w, y: toward.y };
    }
    if (toward.x >= b.x && toward.x <= b.x + b.w && (toward.y < b.y || toward.y > b.y + b.h)) {
      return { x: toward.x, y: toward.y < c.y ? b.y : b.y + b.h };
    }
    const dx = toward.x - c.x;
    const dy = toward.y - c.y;
    const side: Side = Math.abs(dx) / (b.w / 2 || 1) > Math.abs(dy) / (b.h / 2 || 1) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'bottom' : 'top';
    return sideMid(b, side);
  };

  if (src && tgt && src === tgt && !waypoints.length) {
    const b = src.box;
    pts = [
      { x: b.x + b.w, y: b.y + b.h * 0.3 },
      { x: b.x + b.w + 30, y: b.y + b.h * 0.3 },
      { x: b.x + b.w + 30, y: b.y + b.h * 0.7 },
      { x: b.x + b.w, y: b.y + b.h * 0.7 },
    ];
  } else if (waypoints.length) {
    const first = waypoints[0];
    const last = waypoints[waypoints.length - 1];
    const start = exit?.point ?? (src ? (ortho ? orthoEnd(src, first) : boundaryPoint(src, first)) : srcPt!);
    const end = entry?.point ?? (tgt ? (ortho ? orthoEnd(tgt, last) : boundaryPoint(tgt, last)) : tgtPt!);
    pts = [start, ...waypoints, end];
    if (ortho) {
      const b = src?.box;
      const startHorizontal = exit?.side
        ? isHoriz(exit.side)
        : b
          ? start.x <= b.x + 0.5 || start.x >= b.x + b.w - 0.5
          : Math.abs(start.y - first.y) < 0.5;
      pts = orthogonalize(pts, startHorizontal);
    }
  } else if (!ortho) {
    const startTarget = entry?.point ?? (tgt ? center(tgt.box) : tgtPt!);
    const endTarget = exit?.point ?? (src ? center(src.box) : srcPt!);
    const start = exit?.point ?? (src ? boundaryPoint(src, startTarget) : srcPt!);
    const end = entry?.point ?? (tgt ? boundaryPoint(tgt, endTarget) : tgtPt!);
    pts = [start, end];
  } else {
    pts = routeOrthogonal(src, tgt, srcPt, tgtPt, exit, entry, edgeStyle, style);
  }

  pts = simplify(pts);
  if (pts.length < 2) return null;

  // Arrow heads.
  const strokeWidth = num(style, 'strokeWidth', 1);
  const stroke = color(style.map['strokeColor'], '#000000');
  const arrows: DrawioArrow[] = [];
  const line = pts.map((p) => ({ ...p }));
  const addArrow = (which: 'start' | 'end') => {
    const kind = style.map[`${which}Arrow`] ?? (which === 'end' ? 'classic' : 'none');
    if (kind === 'none') return;
    const filled = style.map[`${which}Fill`] !== '0';
    const size = Math.max(num(style, `${which}Size`, 6) * 2, 8) * Math.max(1, Math.sqrt(strokeWidth));
    const tip = which === 'end' ? pts[pts.length - 1] : pts[0];
    const from = which === 'end' ? pts[pts.length - 2] : pts[1];
    const a = arrowGeometry(kind, tip, from, size, filled, stroke, paper);
    if (!a) return;
    arrows.push(a);
    if (!filled && HOLLOW_TRIMMED.has(kind)) trimEnd(line, which === 'start', size);
  };
  addArrow('start');
  addArrow('end');

  const radius = on(style, 'rounded') ? 10 : 0;

  // Labels.
  const labels: DrawioLabel[] = [];
  const place = (value: string, lstyle: DrawioStyle, lgeo: Geo | null): void => {
    const gx = lgeo?.x ?? 0;
    const gy = lgeo?.y ?? 0;
    const { p, dir } = pointAlong(pts, (gx + 1) / 2);
    const nrm = { x: -dir.y, y: dir.x };
    const off = lgeo?.offset ?? { x: 0, y: 0 };
    const cx = p.x + nrm.x * gy + off.x;
    const cy = p.y + nrm.y * gy + off.y;
    const rich = readRich(value, lstyle);
    if (!rich.text) return;
    const fs = rich.fontSize ?? num(lstyle, 'fontSize', 11);
    const size = estimateTextBox(rich.text, fs);
    const label = makeLabel(
      value,
      lstyle,
      { x: cx - size.width / 2, y: cy - size.height / 2, width: size.width, height: size.height },
      { fontSize: 11, align: 'center', valign: 'middle', background: 'none' },
    );
    if (label) {
      // an edge label that is only "vertical-aligned" still belongs at its anchor point
      label.valign = 'middle';
      label.align = 'center';
      label.background = label.background === paper ? null : label.background;
      labels.push(label);
    }
  };
  if (cell.value) place(cell.value, style, geo);
  for (const lc of labelCells) {
    if (lc.value) place(lc.value, lc.style, lc.geo);
  }

  const strokeColor = stroke;
  return {
    id: cell.id,
    d: polylinePath(simplify(line), radius),
    points: pts,
    stroke: strokeColor,
    strokeWidth,
    dash: dashOf(style, strokeWidth),
    opacity: Math.min(1, Math.max(0, num(style, 'opacity', 100) / 100)),
    arrows,
    labels,
  };
}

function routeOrthogonal(
  src: Terminal | null,
  tgt: Terminal | null,
  srcPt: DrawioPoint | null,
  tgtPt: DrawioPoint | null,
  exit: { point: DrawioPoint; side: Side | null } | null,
  entry: { point: DrawioPoint; side: Side | null } | null,
  edgeStyle: string,
  style: DrawioStyle,
): DrawioPoint[] {
  // Loose ends: connect with a simple elbow.
  if (!src || !tgt) {
    const s = src ? (exit?.point ?? center(src.box)) : srcPt!;
    const e = tgt ? (entry?.point ?? center(tgt.box)) : tgtPt!;
    return orthogonalize([s, e], true);
  }
  const sc = center(src.box);
  const tc = center(tgt.box);
  const dx = tc.x - sc.x;
  const dy = tc.y - sc.y;

  let horizontal: boolean;
  if (edgeStyle.includes('entityrelation')) horizontal = true;
  else if (edgeStyle.includes('elbow') && style.map['elbow'] === 'vertical') horizontal = false;
  else if (edgeStyle.includes('elbow')) horizontal = true;
  else horizontal = Math.abs(dx) / (src.box.w / 2 + tgt.box.w / 2 || 1) > Math.abs(dy) / (src.box.h / 2 + tgt.box.h / 2 || 1);

  const autoSrc: Side = horizontal ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'bottom' : 'top';
  const autoTgt: Side = horizontal ? (dx >= 0 ? 'left' : 'right') : dy >= 0 ? 'top' : 'bottom';
  const sd = exit?.side ?? autoSrc;
  const td = entry?.side ?? autoTgt;

  let s = exit?.point ?? sideMid(src.box, sd);
  let e = entry?.point ?? sideMid(tgt.box, td);

  // Avoid a pointless jog when the two boxes overlap along the shared axis.
  if (!exit && !entry && !isHoriz(sd) && !isHoriz(td)) {
    const lo = Math.max(src.box.x, tgt.box.x);
    const hi = Math.min(src.box.x + src.box.w, tgt.box.x + tgt.box.w);
    if (lo < hi) {
      const m = (lo + hi) / 2;
      s = { x: m, y: s.y };
      e = { x: m, y: e.y };
    }
  } else if (!exit && !entry && isHoriz(sd) && isHoriz(td)) {
    const lo = Math.max(src.box.y, tgt.box.y);
    const hi = Math.min(src.box.y + src.box.h, tgt.box.y + tgt.box.h);
    if (lo < hi) {
      const m = (lo + hi) / 2;
      s = { x: s.x, y: m };
      e = { x: e.x, y: m };
    }
  }
  return orthoRoute(s, sd, e, td);
}
