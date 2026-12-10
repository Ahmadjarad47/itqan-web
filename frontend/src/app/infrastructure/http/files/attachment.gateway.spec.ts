import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HttpAttachmentGateway } from './attachment.gateway';

describe('HttpAttachmentGateway.officeSession', () => {
  let gateway: HttpAttachmentGateway;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    gateway = TestBed.inject(HttpAttachmentGateway);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('maps the server url and the config', async () => {
    const result = gateway.officeSession('f1');
    const call = backend.expectOne('/api/v1/files/f1/office/session');
    expect(call.request.method).toBe('POST');
    call.flush({ documentServerUrl: '/office', config: { document: { key: 'k' } }, token: 't' });
    expect(await result).toEqual({ documentServerUrl: '/office', config: { document: { key: 'k' } } });
  });

  it('answers null on 404 (editor off or not an Office file)', async () => {
    const result = gateway.officeSession('f1');
    backend.expectOne('/api/v1/files/f1/office/session').flush({ code: 'File.OfficeNotAvailable' }, { status: 404, statusText: 'Not Found' });
    expect(await result).toBeNull();
  });

  it('rethrows other failures', async () => {
    const result = gateway.officeSession('f1');
    backend.expectOne('/api/v1/files/f1/office/session').flush(null, { status: 500, statusText: 'Server Error' });
    await expect(result).rejects.toBeTruthy();
  });
});
