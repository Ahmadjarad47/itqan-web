import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { AttachmentGateway } from '@domain/ports/attachment.gateway';
import { beforeEach, describe, expect, it } from 'vitest';
import { FileViewer, PreviewStatus } from './file-viewer';

@Component({
  imports: [FileViewer],
  template: `<app-file-viewer [blob]="blob" [fileId]="fileId" [fileName]="name" [previewBlob]="preview" [previewStatus]="status" (download)="downloads = downloads + 1" />`,
})
class Host {
  blob = new Blob(['x']);
  name = 'a.zip';
  fileId: string | null = null;
  preview: Blob | null = null;
  status: PreviewStatus = 'none';
  downloads = 0;
}

async function render(name: string, status: PreviewStatus = 'none', preview: Blob | null = null, fileId: string | null = null) {
  const fixture = TestBed.createComponent(Host);
  Object.assign(fixture.componentInstance, { name, status, preview, fileId });
  fixture.detectChanges();
  for (let i = 0; i < 20; i++) {
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 25));
    fixture.detectChanges();
  }
  return fixture;
}

const text = (f: { nativeElement: HTMLElement }) => f.nativeElement.textContent ?? '';

describe('FileViewer', () => {
  let session: unknown = null;
  beforeEach(() => {
    session = null;
    TestBed.configureTestingModule({ providers: [{ provide: AttachmentGateway, useValue: { officeSession: async () => session } }] });
  });

  it('shows the info card with download for unknown types', async () => {
    const f = await render('backup.rar');
    expect(text(f)).toContain('لا يمكن عرض هذا النوع داخل التطبيق');
    (f.nativeElement.querySelector('button') as HTMLButtonElement).click();
    expect(f.componentInstance.downloads).toBe(1);
  });

  it('shows the editor note for office files', async () => {
    const f = await render('a.docx');
    expect(text(f)).toContain('سيتم فتحه في محرر المستندات');
  });

  it('opens office files in the editor viewer when the file id is known', async () => {
    session = { documentServerUrl: '/office', config: {} };
    const f = await render('a.docx', 'none', null, 'f1');
    expect(f.nativeElement.querySelector('app-office-viewer')).not.toBeNull();
    expect(f.nativeElement.querySelector('.info')).toBeNull();
  });

  it('falls back to the info card when the editor is unavailable', async () => {
    session = null;
    const f = await render('a.docx', 'none', null, 'f1');
    expect(f.nativeElement.querySelector('.info')).not.toBeNull();
    expect(text(f)).toContain('تنزيل');
  });

  it('shows pending and failed messages for dwg without a ready preview', async () => {
    expect(text(await render('a.dwg', 'pending'))).toContain('جاري تجهيز المعاينة…');
    expect(text(await render('a.dwg', 'failed'))).toContain('تعذّر تجهيز المعاينة');
    expect(text(await render('a.dwg', 'ready', null))).toContain('لا يمكن عرض');
  });

  it('picks the text viewer for txt files', async () => {
    const f = await render('a.txt');
    expect(f.nativeElement.querySelector('app-text-viewer')).not.toBeNull();
    expect(f.nativeElement.querySelector('.info')).toBeNull();
  });

  it('picks the archive, draw.io and solidworks viewers', async () => {
    expect((await render('a.zip')).nativeElement.querySelector('app-archive-viewer')).not.toBeNull();
    expect((await render('a.drawio')).nativeElement.querySelector('app-drawio-viewer')).not.toBeNull();
    expect((await render('a.draw')).nativeElement.querySelector('app-drawio-viewer')).not.toBeNull();
    expect((await render('a.sldprt')).nativeElement.querySelector('app-solidworks-viewer')).not.toBeNull();
  });

  it('picks the image and pdf viewers', async () => {
    expect((await render('a.png')).nativeElement.querySelector('app-image-viewer')).not.toBeNull();
    expect((await render('a.pdf')).nativeElement.querySelector('app-pdf-viewer')).not.toBeNull();
  });
});
