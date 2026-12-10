import { TestBed } from '@angular/core/testing';
import { FileTypeGateway } from '@domain/ports/file-type.gateway';
import { FileDrop } from './file-drop';

describe('FileDrop', () => {
  async function setup() {
    TestBed.configureTestingModule({
      providers: [{ provide: FileTypeGateway, useValue: { list: async () => [{ kind: 'model3d', label: 'x', extensions: ['sldasm'], version: 1 }] } }],
    });
    const fixture = TestBed.createComponent(FileDrop);
    fixture.componentRef.setInput('kind', 'model3d');
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('follows the stored list in the accept attribute and the hint', async () => {
    const fixture = await setup();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('input')?.getAttribute('accept')).toBe('.sldasm');
    expect(el.querySelector('small')?.textContent).toBe('SLDASM');
  });

  it('rejects a file outside the stored list', async () => {
    const fixture = await setup();
    const rejected: unknown[] = [];
    const added: unknown[] = [];
    fixture.componentInstance.rejected.subscribe((r) => rejected.push(r));
    fixture.componentInstance.added.subscribe((a) => added.push(a));
    const input = (fixture.nativeElement as HTMLElement).querySelector('input') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'a.step'), new File(['x'], 'b.sldasm')] });
    input.dispatchEvent(new Event('change'));
    expect(rejected.length).toBe(1);
    expect(added.length).toBe(1);
  });
});
