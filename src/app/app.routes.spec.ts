import { Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { DATA_MANAGEMENT, EDITORIAL_VIEW_STORE, TAG_CATALOG, VIEW_STORE } from './app.providers';
import { Auth } from './services/auth/auth.service';
import { Overview } from './components/overview/overview.component';
import { ViewPage } from './components/view-page/view-page.component';
import { TopicView } from './components/topic-view/topic-view.component';
import { Editorial } from './components/editorial/editorial.component';
import { NotFound } from './components/not-found/not-found.component';
import { NoAccess } from './components/no-access/no-access.component';
import { VIEWS } from './components/topic-view/topic-views.data';
import type { TopicView as View } from './models/topic-view.models';

@Component({ selector: 'app-topic-view', template: '<h1>{{ view().question }}</h1>' })
class TopicStub {
  readonly view = input.required<View>();
  readonly data = input<unknown>();
  readonly authorizeExport = input<() => Promise<void>>();
}

describe('Anwendungseinstieg und Routen mit lokalen Stubs', () => {
  const originalObserver = Object.getOwnPropertyDescriptor(globalThis, 'IntersectionObserver');
  beforeAll(() => {
    Object.defineProperty(globalThis, 'IntersectionObserver', {
      configurable: true,
      writable: true,
      value: class {
        observe() {
          /* Visibility stays under explicit test control. */
        }
        unobserve() {
          /* No browser observer in jsdom. */
        }
        disconnect() {
          /* No browser observer in jsdom. */
        }
      },
    });
  });
  afterAll(() => {
    if (originalObserver)
      Object.defineProperty(globalThis, 'IntersectionObserver', originalObserver);
    else Reflect.deleteProperty(globalThis, 'IntersectionObserver');
  });
  let allowed: boolean;
  beforeEach(() => {
    allowed = false;
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        { provide: VIEW_STORE, useValue: { all: async () => [VIEWS[0]] } },
        { provide: EDITORIAL_VIEW_STORE, useValue: null },
        {
          provide: DATA_MANAGEMENT,
          useValue: {
            indicators: async () => [],
            spatialLevels: async () => [],
            topics: async () => [],
            georesources: async () => [],
          },
        },
        {
          provide: TAG_CATALOG,
          useValue: { all: async () => ({ ageCohorts: [], lifeSituations: [], topicFields: [] }) },
        },
        {
          provide: Auth,
          useValue: {
            accessEpoch: signal(0),
            canEdit: signal(false),
            globalAdmin: signal(false),
            ownerOrganizations: signal<string[]>([]),
            error: signal(null),
            signedIn: signal(false),
            logoutFailed: signal(false),
            requireEditorSession: async () => {
              if (!allowed) throw new Error('Lokaler Rollenstub');
            },
          },
        },
      ],
    });
    TestBed.overrideComponent(ViewPage, {
      remove: { imports: [TopicView] },
      add: { imports: [TopicStub] },
    });
  });

  it('öffnet die Übersicht als Einstieg und folgt ihrem echten Themenlink', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/', Overview);
    // Allow the parallel catalog and KomMonitor reference reads to finish.
    await new Promise((done) => setTimeout(done));
    await harness.fixture.whenStable();
    harness.detectChanges();
    const link = harness.routeNativeElement!.querySelector<HTMLAnchorElement>(
      `a[href="/ansicht/${VIEWS[0].id}"]`
    );
    expect(link).not.toBeNull();
    await harness.navigateByUrl(link!.getAttribute('href')!, ViewPage);
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(harness.routeNativeElement!.textContent).toContain(VIEWS[0].question);
  });

  it('bindet beim direkten Aufruf das Kennzeichen samt Query und Fragment an die Ansicht', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl(`/ansicht/${VIEWS[0].id}?jahr=2025#werte`, ViewPage);
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(page.id()).toBe(VIEWS[0].id);
    expect(harness.routeNativeElement!.textContent).toContain(VIEWS[0].question);
  });

  it('zeigt bei einem unbekannten Kennzeichen den fachlichen Fehler am unveränderten Link', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/ansicht/nicht-vorhanden', ViewPage);
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(harness.routeNativeElement!.querySelector('[role="alert"]')!.textContent).toContain(
      'nicht verfügbar'
    );
    expect(TestBed.inject(Router).url).toBe('/ansicht/nicht-vorhanden');
  });

  it.each(['/ungueltiger-pfad', '/ansicht', '/ansicht/id/zuviel', '/redaktion/zuviel'])(
    'behandelt %s als Fehlerseite, auch wenn ein HTTP-Server Fallback-HTML liefert',
    async (url) => {
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(url, NotFound);
      expect(harness.routeNativeElement!.querySelector('h1')!.textContent).toContain(
        'nicht verfügbar'
      );
      expect(TestBed.inject(Router).url).toBe(url);
      expect(harness.routeNativeElement!.querySelector('a')!.getAttribute('href')).toBe('/');
    }
  );

  it('leitet einen unberechtigten Redaktionsaufruf zum Zugriffshinweis', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/redaktion', NoAccess);
    expect(TestBed.inject(Router).url).toBe('/kein-zugriff');
  });

  it('öffnet die Redaktion mit lokal bestätigter Rolle', async () => {
    allowed = true;
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/redaktion', Editorial);
    expect(harness.routeNativeElement!.querySelector('h1')).not.toBeNull();
    expect(TestBed.inject(Router).url).toBe('/redaktion');
  });
});
