import { describe, expect, it } from 'vitest';
import { deflateSync, strToU8 } from 'three/examples/jsm/libs/fflate.module.js';
import { htmlToText, parseDrawio, parseStyle } from './drawio';

const model = (cells: string, attrs = '') =>
  `<mxGraphModel ${attrs}><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel>`;

const vertex = (id: string, style: string, x: number, y: number, w: number, h: number, value = '', parent = '1') =>
  `<mxCell id="${id}" value="${value}" style="${style}" vertex="1" parent="${parent}">` +
  `<mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry"/></mxCell>`;

describe('parseStyle', () => {
  it('keeps the first bare token as the name and splits key=value pairs', () => {
    const s = parseStyle('rhombus;html=1;fillColor=#fff;');
    expect(s.names).toEqual(['rhombus']);
    expect(s.map['html']).toBe('1');
    expect(s.map['fillColor']).toBe('#fff');
  });
});

describe('parseDrawio', () => {
  it('reads one page per <diagram> and the page background', () => {
    const xml = `<mxfile>
      <diagram name="الأولى">${model(vertex('a', 'rounded=1;fillColor=#e1edea;strokeColor=none', 10, 20, 100, 40, 'A'), 'background="#f5f4ef"')}</diagram>
      <diagram name="Two">${model(vertex('b', '', 0, 0, 50, 50, 'B'))}</diagram>
    </mxfile>`;
    const pages = parseDrawio(xml);
    expect(pages.map((p) => p.name)).toEqual(['الأولى', 'Two']);
    expect(pages[0].background).toBe('#f5f4ef');
    expect(pages[1].background).toBeNull();
    const a = pages[0].shapes[0];
    expect(a).toMatchObject({ id: 'a', kind: 'rect', x: 10, y: 20, width: 100, height: 40, fill: '#e1edea', stroke: 'none' });
    expect(a.outline).toContain('A'); // rounded corners use arcs
    expect(pages[1].shapes[0]).toMatchObject({ fill: '#ffffff', stroke: '#000000' });
    expect(pages[0].bounds.width).toBeGreaterThan(100);
  });

  it('accepts a bare <mxGraphModel> file', () => {
    const pages = parseDrawio(model(vertex('a', '', 0, 0, 10, 10, 'x')));
    expect(pages).toHaveLength(1);
    expect(pages[0].shapes).toHaveLength(1);
  });

  it('inflates a compressed diagram (base64 + raw deflate + URL encoding)', () => {
    const inner = model(vertex('z', 'ellipse', 5, 6, 70, 30, 'مرحبا'));
    const packed = btoa(String.fromCharCode(...deflateSync(strToU8(encodeURIComponent(inner)))));
    const pages = parseDrawio(`<mxfile><diagram name="Packed">${packed}</diagram></mxfile>`);
    expect(pages).toHaveLength(1);
    expect(pages[0].shapes[0]).toMatchObject({ id: 'z', kind: 'ellipse', x: 5, y: 6 });
    expect(pages[0].shapes[0].label?.text).toBe('مرحبا');
    expect(pages[0].shapes[0].label?.rtl).toBe(true);
  });

  it('returns no pages for garbage', () => {
    expect(parseDrawio('not xml')).toEqual([]);
    expect(parseDrawio('<html/>')).toEqual([]);
    expect(parseDrawio('<mxfile><diagram name="x">@@@@</diagram></mxfile>')).toEqual([]);
  });

  it('accumulates parent offsets (swimlane children, nested groups)', () => {
    const cells =
      vertex('lane', 'swimlane;startSize=28', 100, 200, 200, 120, 'جدول') +
      vertex('row', 'text;align=left', 0, 28, 200, 26, 'id', 'lane') +
      vertex('grp', 'group', 50, 50, 300, 300, '', '1') +
      vertex('inner', '', 10, 10, 40, 40, '', 'grp');
    const [page] = parseDrawio(model(cells));
    const byId = Object.fromEntries(page.shapes.map((s) => [s.id, s]));
    expect(byId['lane'].kind).toBe('swimlane');
    expect(byId['lane'].header).not.toBeNull();
    expect(byId['row']).toMatchObject({ x: 100, y: 228, kind: 'text' });
    expect(byId['inner']).toMatchObject({ x: 60, y: 60 });
    expect(byId['grp'].kind).toBe('group');
  });

  it('skips hidden cells and their children', () => {
    const cells =
      `<mxCell id="h" style="" vertex="1" visible="0" parent="1"><mxGeometry x="0" y="0" width="10" height="10" as="geometry"/></mxCell>` +
      vertex('kid', '', 1, 1, 5, 5, '', 'h') +
      vertex('ok', '', 0, 0, 5, 5);
    const [page] = parseDrawio(model(cells));
    expect(page.shapes.map((s) => s.id)).toEqual(['ok']);
  });

  it('reads UserObject / object wrappers (label attribute, style on the inner cell)', () => {
    const cells =
      `<UserObject label="&lt;b&gt;Wrapped&lt;/b&gt;" id="u1"><mxCell style="rhombus;html=1;" vertex="1" parent="1">` +
      `<mxGeometry x="0" y="0" width="80" height="60" as="geometry"/></mxCell></UserObject>`;
    const [page] = parseDrawio(model(cells));
    expect(page.shapes[0]).toMatchObject({ id: 'u1', kind: 'rhombus' });
    expect(page.shapes[0].label).toMatchObject({ text: 'Wrapped', bold: true });
  });

  it('turns an HTML label into plain text with line breaks and no tags', () => {
    const html = '&lt;div dir=&quot;rtl&quot;&gt;سطر أول&lt;br&gt;سطر &lt;b&gt;ثانٍ&lt;/b&gt;&lt;/div&gt;&lt;div&gt;third&lt;/div&gt;&lt;script&gt;alert(1)&lt;/script&gt;';
    const [page] = parseDrawio(model(vertex('t', 'text;html=1;fontSize=14;', 0, 0, 200, 80, html)));
    const label = page.shapes[0].label!;
    expect(label.text).toBe('سطر أول\nسطر ثانٍ\nthird');
    expect(label.text).not.toMatch(/[<>]/);
    expect(label.fontSize).toBe(14);
    expect(htmlToText('a<br>b<p>c</p>d')).toBe('a\nb\nc\nd');
  });

  it('does not treat a non-html value as markup', () => {
    const [page] = parseDrawio(model(vertex('t', '', 0, 0, 100, 30, '&lt;b&gt;x&lt;/b&gt;')));
    expect(page.shapes[0].label?.text).toBe('<b>x</b>');
  });

  it('routes an edge through its waypoints and adds an end arrow', () => {
    const cells =
      vertex('a', '', 0, 0, 100, 40, 'A') +
      vertex('b', '', 300, 200, 100, 40, 'B') +
      `<mxCell id="e" value="uses" style="endArrow=block;endFill=1;strokeColor=#ff0000;" edge="1" parent="1" source="a" target="b">` +
      `<mxGeometry relative="1" as="geometry"><Array as="points"><mxPoint x="200" y="20"/><mxPoint x="200" y="220"/></Array></mxGeometry></mxCell>`;
    const [page] = parseDrawio(model(cells));
    const e = page.edges[0];
    expect(e.points).toHaveLength(4);
    expect(e.points[1]).toEqual({ x: 200, y: 20 });
    expect(e.points[2]).toEqual({ x: 200, y: 220 });
    // starts on the boundary of A (right side) and ends on the boundary of B (left side)
    expect(e.points[0].x).toBeCloseTo(100);
    expect(e.points[3].x).toBeCloseTo(300);
    expect(e.stroke).toBe('#ff0000');
    expect(e.arrows).toHaveLength(1);
    expect(e.labels[0].text).toBe('uses');
    expect(e.d.startsWith('M')).toBe(true);
  });

  it('draws no arrow with endArrow=none and a start arrow when startArrow is set', () => {
    const cells =
      vertex('a', '', 0, 0, 100, 40) +
      vertex('b', '', 300, 0, 100, 40) +
      `<mxCell id="e" style="endArrow=none;startArrow=ERmany;" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"/></mxCell>`;
    const [page] = parseDrawio(model(cells));
    expect(page.edges[0].arrows).toHaveLength(1);
    expect(page.edges[0].points).toEqual([
      { x: 100, y: 20 },
      { x: 300, y: 20 },
    ]);
  });

  it('routes orthogonal edges with right angles only and honours exit/entry ports', () => {
    const cells =
      vertex('a', '', 0, 0, 100, 40) +
      vertex('b', '', 300, 200, 100, 40) +
      `<mxCell id="e" style="edgeStyle=orthogonalEdgeStyle;exitX=1;exitY=0.5;entryX=0.5;entryY=0;" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"/></mxCell>`;
    const [page] = parseDrawio(model(cells));
    const pts = page.edges[0].points;
    expect(pts[0]).toEqual({ x: 100, y: 20 });
    expect(pts[pts.length - 1]).toEqual({ x: 350, y: 200 });
    for (let i = 1; i < pts.length; i++) {
      expect(pts[i].x === pts[i - 1].x || pts[i].y === pts[i - 1].y).toBe(true);
    }
  });

  it('places edge labels held in child cells near the edge midpoint', () => {
    const cells =
      vertex('a', '', 0, 0, 100, 40) +
      vertex('b', '', 300, 0, 100, 40) +
      `<mxCell id="e" style="" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"/></mxCell>` +
      `<mxCell id="l" value="1..n" style="edgeLabel;html=1;" vertex="1" connectable="0" parent="e"><mxGeometry relative="1" as="geometry"><mxPoint as="offset"/></mxGeometry></mxCell>`;
    const [page] = parseDrawio(model(cells));
    expect(page.shapes.map((s) => s.id)).toEqual(['a', 'b']); // the label is not a shape
    const l = page.edges[0].labels[0];
    expect(l.text).toBe('1..n');
    expect(l.x + l.width / 2).toBeCloseTo(200);
    expect(l.y + l.height / 2).toBeCloseTo(20);
  });

  it('uses data: images only; http(s) images become a placeholder', () => {
    const png = 'iVBORw0KGgo=';
    const cells =
      vertex('ok', `shape=image;image=data:image/png,${png};`, 0, 0, 40, 40) +
      vertex('web', 'shape=image;image=https://example.com/x.png;', 50, 0, 40, 40) +
      vertex('web2', 'image;image=http://example.com/x.png;', 100, 0, 40, 40) +
      vertex('evil', 'shape=image;image=data:text/html,alert(1);', 150, 0, 40, 40);
    const [page] = parseDrawio(model(cells));
    const byId = Object.fromEntries(page.shapes.map((s) => [s.id, s]));
    expect(byId['ok'].kind).toBe('image');
    expect(byId['ok'].image).toBe(`data:image/png;base64,${png}`);
    for (const id of ['web', 'web2', 'evil']) {
      expect(byId[id].kind).toBe('placeholder');
      expect(byId[id].image).toBeNull();
    }
    expect(JSON.stringify(page)).not.toContain('example.com');
  });

  it('maps the common shapes and falls back to a rectangle', () => {
    const cells =
      vertex('r', 'rounded=1;arcSize=30', 0, 0, 80, 40) +
      vertex('el', 'ellipse', 0, 0, 80, 40) +
      vertex('rh', 'rhombus', 0, 0, 80, 40) +
      vertex('cy', 'shape=cylinder3;size=12', 0, 0, 80, 60) +
      vertex('tr', 'triangle', 0, 0, 80, 60) +
      vertex('hx', 'shape=hexagon', 0, 0, 80, 60) +
      vertex('un', 'shape=mxgraph.something.unknown', 0, 0, 80, 60);
    const kinds = parseDrawio(model(cells))[0].shapes.map((s) => s.kind);
    expect(kinds).toEqual(['rect', 'ellipse', 'rhombus', 'cylinder', 'triangle', 'hexagon', 'rect']);
  });

  it('keeps dashed, opacity and strokeWidth', () => {
    const [page] = parseDrawio(model(vertex('a', 'dashed=1;opacity=7;strokeWidth=2;strokeColor=#2c6a5f', 0, 0, 10, 10)));
    expect(page.shapes[0].dash).not.toBeNull();
    expect(page.shapes[0].opacity).toBeCloseTo(0.07);
    expect(page.shapes[0].strokeWidth).toBe(2);
  });
});

describe('inline HTML styling', () => {
  it('lets an inline font size win over the cell style', () => {
    const html = '&lt;div&gt;&lt;b style=&quot;font-size:24px&quot;&gt;Title&lt;/b&gt;&lt;/div&gt;';
    const [page] = parseDrawio(model(vertex('t', 'text;html=1;fontSize=13;', 0, 0, 300, 40, html)));
    expect(page.shapes[0].label).toMatchObject({ text: 'Title', fontSize: 24, bold: true });
  });
});
