import { TestBed } from '@angular/core/testing';
import { VersionsBadge, versionsText } from './versions-badge';

describe('VersionsBadge (part 19)', () => {
  function render(inputs: { variability: 'fixed' | 'variable' | null; count: number; current: string | null }): HTMLElement {
    const fixture = TestBed.createComponent(VersionsBadge);
    fixture.componentRef.setInput('variability', inputs.variability);
    fixture.componentRef.setInput('count', inputs.count);
    fixture.componentRef.setInput('current', inputs.current);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the count and the current version code in the tooltip for a variable component with versions', () => {
    const badge = render({ variability: 'variable', count: 3, current: 'ATL-1_v2' }).querySelector('.badge--dot') as HTMLElement;
    expect(badge.textContent).toContain('متغير · 3 إصدارات');
    expect(badge.title).toContain('ATL-1_v2');
  });

  it('shows nothing for fixed or unclassified components, or when no version is active', () => {
    expect(render({ variability: 'fixed', count: 2, current: null }).querySelector('.badge')).toBeNull();
    expect(render({ variability: null, count: 0, current: null }).querySelector('.badge')).toBeNull();
    expect(render({ variability: 'variable', count: 0, current: null }).querySelector('.badge')).toBeNull();
  });

  it('writes one and two versions the Arabic way', () => {
    expect([versionsText(1), versionsText(2), versionsText(5)]).toEqual(['إصدار واحد', 'إصداران', '5 إصدارات']);
  });
});
