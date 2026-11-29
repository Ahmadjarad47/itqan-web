import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { HttpCustomValuesGateway } from './custom-values.gateway';

describe('HttpCustomValuesGateway', () => {
  let gateway: HttpCustomValuesGateway;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    gateway = TestBed.inject(HttpCustomValuesGateway);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  // The web server appends the encoding to the ETag of a compressed response.
  for (const etag of ['"12"', '"12-gzip"', '"12-zstd"', '"12-br"']) {
    it(`reads the new version from the ETag ${etag}`, async () => {
      const saved = gateway.save('bomNode', 'p1', 11, {});
      backend.expectOne('/api/v1/custom-fields/values/bom-node/p1').flush({ values: {}, missing: [] }, { headers: { ETag: etag } });

      expect((await saved).version).toBe(12);
    });
  }
});
