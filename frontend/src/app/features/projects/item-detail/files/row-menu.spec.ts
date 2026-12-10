import { TestBed } from '@angular/core/testing';
import { RowMenu } from './row-menu';

describe('RowMenu', () => {
  function setup() {
    const fixture = TestBed.createComponent(RowMenu);
    fixture.componentRef.setInput('items', [
      { key: 'open', label: 'فتح', icon: 'eye' },
      { key: 'delete', label: 'حذف', icon: 'trash', danger: true },
    ]);
    fixture.detectChanges();
    document.body.appendChild(fixture.nativeElement);
    return fixture;
  }

  const list = (fixture: ReturnType<typeof setup>) => (fixture.nativeElement as HTMLElement).querySelector('.list');
  const trigger = (fixture: ReturnType<typeof setup>) => (fixture.nativeElement as HTMLElement).querySelector('button') as HTMLButtonElement;

  it('stays open when the page scrolls right after the click (smooth scrolling still gliding)', () => {
    const fixture = setup();
    trigger(fixture).click();
    fixture.detectChanges();
    expect(list(fixture)).not.toBeNull();

    window.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    expect(list(fixture)).not.toBeNull();
    fixture.nativeElement.remove();
  });

  it('closes once its button has scrolled out of sight', () => {
    const fixture = setup();
    trigger(fixture).click();
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    host.getBoundingClientRect = () => ({ top: window.innerHeight + 50, bottom: window.innerHeight + 80, left: 0, right: 30, width: 30, height: 30, x: 0, y: window.innerHeight + 50, toJSON: () => ({}) });

    window.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    expect(list(fixture)).toBeNull();
    host.remove();
  });

  it('emits the chosen item and closes', () => {
    const fixture = setup();
    const chosen: string[] = [];
    fixture.componentInstance.chosen.subscribe((key) => chosen.push(key));
    trigger(fixture).click();
    fixture.detectChanges();
    (list(fixture)!.querySelectorAll('button')[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(chosen).toEqual(['delete']);
    expect(list(fixture)).toBeNull();
    fixture.nativeElement.remove();
  });
});
