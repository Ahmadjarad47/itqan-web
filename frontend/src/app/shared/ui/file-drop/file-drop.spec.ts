import { TestBed } from '@angular/core/testing';
import { FileTypeGateway } from '@domain/ports/file-type.gateway';
import { FileDrop } from './file-drop';

describe('FileDrop', () => {
  /** The server's lists; a test may change them after the component first read them. */
  let model3d: string[];

  async function setup() {
    model3d = ['sldasm'];
    TestBed.configureTestingModule({
      providers: [
        {
          provide: FileTypeGateway,
          useValue: {
            list: async () => [
              { kind: 'model3d', label: 'x', extensions: [...model3d], version: 1 },
              { kind: 'quality', label: 'y', extensions: ['xlsx'], version: 1 },
            ],
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(FileDrop);
    fixture.componentRef.setInput('kind', 'model3d');
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  /** Picks files through the input and waits for the (async) check. */
  async function pick(fixture: Awaited<ReturnType<typeof setup>>, files: File[]) {
    const input = (fixture.nativeElement as HTMLElement).querySelector('input') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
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
    await pick(fixture, [new File(['x'], 'a.step'), new File(['x'], 'b.sldasm')]);
    expect(rejected.length).toBe(1);
    expect(added.length).toBe(1);
  });

  it('with anyKind accepts the union of every list', async () => {
    const fixture = await setup();
    fixture.componentRef.setInput('anyKind', true);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const accept = el.querySelector('input')?.getAttribute('accept') ?? '';
    expect(accept).toContain('.sldasm');
    expect(accept).toContain('.xlsx');
    const rejected: unknown[] = [];
    const added: { name: string }[][] = [];
    fixture.componentInstance.rejected.subscribe((r) => rejected.push(r));
    fixture.componentInstance.added.subscribe((a) => added.push(a));
    await pick(fixture, [new File(['x'], 'a.xlsx'), new File(['x'], 'b.exe')]);
    expect(added[0].map((f) => f.name)).toEqual(['a.xlsx']);
    expect(rejected.length).toBe(1);
  });

  it('accepts an extension the administrator added after the screen was opened, in any letter case', async () => {
    const fixture = await setup();
    model3d.push('3mf'); // added on the file types page in another tab
    const rejected: unknown[] = [];
    const added: { name: string }[][] = [];
    fixture.componentInstance.rejected.subscribe((r) => rejected.push(r));
    fixture.componentInstance.added.subscribe((a) => added.push(a));
    await pick(fixture, [new File(['x'], 'Flight Stick Mount.3MF')]);
    expect(rejected).toEqual([]);
    expect(added[0].map((f) => f.name)).toEqual(['Flight Stick Mount.3MF']);
  });
});
