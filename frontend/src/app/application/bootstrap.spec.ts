import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Permission } from '@domain/models';
import { provideInfrastructure } from '@infrastructure/provide-infrastructure';
import { ApplicationState } from './bootstrap';
import { SessionStore } from './state/session.store';

const settle = () => new Promise((resolve) => setTimeout(resolve));
const page = (items: unknown[]) => ({ items, page: 1, pageSize: 200, total: items.length, hasNextPage: false });

describe('data is loaded when a screen needs it', () => {
  let state: ApplicationState;
  let http: HttpTestingController;
  const paths = () => http.match(() => true).map((call) => (call.flush(page([])), call.request.urlWithParams));

  const signIn = (...permissions: Permission[]) =>
    TestBed.inject(SessionStore).user.set({ id: 'me', name: 'me', permissions } as never);

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideInfrastructure(), provideHttpClientTesting()] });
    state = TestBed.inject(ApplicationState);
    http = TestBed.inject(HttpTestingController);
  });

  it('asks only for the lists the screen names, and only once', async () => {
    const first = state.ensure(['departments']);
    const second = state.ensure(['departments']);
    await settle();

    expect(paths()).toEqual(['/api/v1/departments?page=1&pageSize=200']);
    await Promise.all([first, second]);
    await state.ensure(['departments']);
    await settle();
    expect(paths()).toEqual([]);
  });

  it('does not ask for a list the employee may not read', async () => {
    signIn();

    await state.ensure(['materials', 'workstations']);

    expect(paths()).toEqual([]);
  });

  it('asks again after a failed read', async () => {
    const failing = state.ensure(['departments']);
    await settle();
    http.expectOne('/api/v1/departments?page=1&pageSize=200').flush('', { status: 500, statusText: 'x' });
    await failing;

    const again = state.ensure(['departments']);
    await settle();

    expect(paths()).toHaveLength(1);
    await again;
  });

  it('reads nothing more when the live channel comes back before any screen loaded data', async () => {
    await state.reload();
    await settle();

    expect(paths()).toEqual([]);
  });
});
