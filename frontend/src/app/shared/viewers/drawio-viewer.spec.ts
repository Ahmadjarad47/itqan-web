import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { DrawioViewer } from './drawio-viewer';

const xml = `<mxfile>
  <diagram name="Page A"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
    <mxCell id="a" value="مرحبا" style="rounded=1;" vertex="1" parent="1"><mxGeometry x="0" y="0" width="100" height="40" as="geometry"/></mxCell>
    <mxCell id="b" value="B" style="" vertex="1" parent="1"><mxGeometry x="200" y="0" width="100" height="40" as="geometry"/></mxCell>
    <mxCell id="e" value="uses" style="edgeStyle=orthogonalEdgeStyle;" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"/></mxCell>
  </root></mxGraphModel></diagram>
  <diagram name="Page B"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
    <mxCell id="c" value="C" style="ellipse;" vertex="1" parent="1"><mxGeometry x="0" y="0" width="60" height="60" as="geometry"/></mxCell>
  </root></mxGraphModel></diagram>
</mxfile>`;

async function render(content: string) {
  const fixture = TestBed.createComponent(DrawioViewer);
  fixture.componentRef.setInput('blob', new Blob([content]));
  fixture.componentRef.setInput('fileName', 'x.drawio');
  fixture.detectChanges();
  await fixture.whenStable();
  await new Promise((r) => setTimeout(r, 20));
  fixture.detectChanges();
  return fixture;
}

describe('DrawioViewer', () => {
  it('draws the shapes, the edge and the labels as SVG and switches pages', async () => {
    const fixture = await render(xml);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('svg')).not.toBeNull();
    expect(el.querySelectorAll('svg path').length).toBeGreaterThanOrEqual(4); // 2 boxes + edge + arrow
    expect(el.querySelector('svg')?.textContent).toContain('مرحبا');
    expect(el.querySelector('svg')?.textContent).toContain('uses');
    const tabs = Array.from(el.querySelectorAll('.pages button')).map((b) => b.textContent?.trim());
    expect(tabs).toEqual(['Page A', 'Page B']);

    (el.querySelectorAll('.pages button')[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('svg')?.textContent).toContain('C');
    expect(el.querySelector('svg')?.textContent).not.toContain('مرحبا');
  });

  it('shows the error state for a file that is not a diagram', async () => {
    const fixture = await render('hello');
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('svg')).toBeNull();
    expect(el.querySelector('.status.error')?.textContent).toContain('تعذّر قراءة المخطط');
  });
});
