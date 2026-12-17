import {
  type ComponentFixture,
  DeferBlockBehavior,
  DeferBlockState,
  TestBed,
} from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { Overview } from 'app/components/overview/overview.component';
import { DATA_MANAGEMENT, VIEW_STORE } from 'app/app.providers';
import { Auth } from 'app/services/auth/auth.service';
import { routes } from 'app/app.routes';
import type { Indicator, Topic } from 'app/models/domain.models';
import type { TopicView } from 'app/models/topic-view.models';
import type { ViewStore } from 'app/services/view-store/view-store.service';

const VIEW: TopicView = {
  id: 'kinderarmut',
  topicField: 'Kinder & Familie',
  question: 'Wo wachsen Kinder mit erhöhtem Armutsrisiko auf?',
  teaser: 'Anteil der unter 18-Jährigen.',
  leadIndicator: 'Testindikator',
  keyStatement: 'Im Mittel {mittel} {einheit}.',
  interpretation: '',
  caveat: '',
  owner: 'Sozialplanung',
  ownerMail: 'sozialplanung@beispiel.de',
  lastReviewed: '05.10.2026',
};

const STORE: ViewStore = {
  all: async () => [VIEW],
  save: async () => undefined,
  remove: async () => undefined,
  reset: async () => undefined,
};

/**
 * Checks that overview links resolve to the topic view route.
 *
 * Renaming source symbols can change link URLs while leaving the route and build intact.
 */
describe('Übersicht', () => {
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
  it('bietet eine Datenkartenvorschau pro veröffentlichter Themenkachel', async () => {
    const fixture = await mount(async () => [VIEW]);
    await settle(fixture);
    expect(TestBed.inject(DATA_MANAGEMENT).dataset).not.toHaveBeenCalled();
    const blocks = await fixture.getDeferBlocks();
    await blocks[0].render(DeferBlockState.Complete);
    expect(fixture.nativeElement.querySelectorAll('app-topic-map-preview')).toHaveLength(1);
  });
  it('erhält Kacheln und DTOs bei gebündelten Hintergrundereignissen und entfernt Entzug', async () => {
    const all = jest.fn().mockResolvedValue([VIEW]);
    const fixture = await mount(all);
    await settle(fixture);
    const card = fixture.nativeElement.querySelector('.cards li');
    const component = fixture.componentInstance as unknown as { all(): TopicView[] };
    const original = component.all()[0];
    let finish!: (views: TopicView[]) => void;
    all.mockImplementationOnce(
      () =>
        new Promise((done) => {
          finish = done;
        })
    );
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    fixture.detectChanges();
    expect(all).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.querySelector('.cards li')).toBe(card);
    finish([{ ...VIEW }]);
    await settle(fixture);
    expect(component.all()[0]).toBe(original);
    expect(fixture.nativeElement.querySelector('.cards li')).toBe(card);
    all.mockResolvedValueOnce([{ ...VIEW, question: 'Geändert' }]);
    window.dispatchEvent(new Event('focus'));
    await settle(fixture);
    expect(card.textContent).toContain('Geändert');
    all.mockResolvedValueOnce([]);
    window.dispatchEvent(new Event('focus'));
    await settle(fixture);
    expect(fixture.nativeElement.querySelector('.cards li')).toBeNull();
  });
  it('zeigt den Verwaltungsblock nur angemeldet mit Bearbeitungsrecht', async () => {
    const fixture = await mount(async () => [VIEW]);
    const auth = TestBed.inject(Auth);
    const entry = () => fixture.nativeElement.querySelector('.management-entry');
    expect(entry()).toBeNull();
    auth.canEdit.set(true);
    fixture.detectChanges();
    expect(entry()).toBeNull();
    auth.canEdit.set(false);
    auth.signedIn.set(true);
    fixture.detectChanges();
    expect(entry()).toBeNull();
    auth.canEdit.set(true);
    fixture.detectChanges();
    expect(entry().querySelector('a').getAttribute('href')).toBe('/redaktion');
    expect(entry().querySelector('button')).toBeNull();
    auth.signedIn.set(false);
    fixture.detectChanges();
    expect(entry()).toBeNull();
  });

  it('bietet nach einem Abmeldefehler keine erneute Anmeldung im Inhaltsbereich an', async () => {
    const fixture = await mount(async () => [VIEW]);
    TestBed.inject(Auth).logoutFailed.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.management-entry')).toBeNull();
  });

  async function mount(
    all: ViewStore['all'],
    reference: { topics: () => Promise<Topic[]>; indicators: () => Promise<Indicator[]> } = {
      topics: async () => [],
      indicators: async () => [],
    }
  ) {
    TestBed.configureTestingModule({
      deferBlockBehavior: DeferBlockBehavior.Manual,
      imports: [Overview],
      providers: [
        provideRouter(routes),
        { provide: VIEW_STORE, useValue: { ...STORE, all } },
        {
          provide: DATA_MANAGEMENT,
          useValue: {
            topics: jest.fn(reference.topics),
            indicators: jest.fn(reference.indicators),
            dataset: jest.fn(),
          },
        },
        {
          provide: Auth,
          useValue: {
            accessEpoch: signal(0),
            canEdit: signal(false),
            signedIn: signal(false),
            logoutFailed: signal(false),
            signIn: jest.fn(),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(Overview);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    return fixture;
  }

  async function settle(fixture: ComponentFixture<Overview>) {
    // Store and KomMonitor topic tree load in parallel; let both settle.
    await new Promise((done) => setTimeout(done));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function button(fixture: ComponentFixture<Overview>, text: string): HTMLButtonElement {
    const found = Array.from(fixture.nativeElement.querySelectorAll('button')).find((element) =>
      (element as HTMLButtonElement).textContent?.includes(text)
    );
    if (!found) throw new Error(`Button fehlt ${text}`);
    return found as HTMLButtonElement;
  }

  function search(fixture: ComponentFixture<Overview>, text: string) {
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input');
    input.value = text;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    return input;
  }

  it('unterscheidet Laden, leeren veröffentlichten Katalog und keinen Suchtreffer', async () => {
    let resolve!: (views: TopicView[]) => void;
    const fixture = await mount(
      () =>
        new Promise((done) => {
          resolve = done;
        })
    );
    const status = fixture.nativeElement.querySelector('[role="status"]');
    expect(status.textContent).toContain('werden geladen');
    expect(fixture.nativeElement.querySelector('.empty')).toBeNull();
    resolve([{ ...VIEW, published: false, ageCohorts: ['Entwurf'] }]);
    await settle(fixture);
    expect(fixture.nativeElement.querySelector('[role="status"]')).toBe(status);
    expect(status.textContent).toContain('Noch keine veröffentlichten');
    expect(fixture.nativeElement.querySelector('.chip')).toBeNull();
    fixture.destroy();
    TestBed.resetTestingModule();
    const populated = await mount(async () => [VIEW]);
    await settle(populated);
    search(populated, 'Kein Treffer');
    expect(populated.nativeElement.querySelector('[role="status"]').textContent).toContain(
      'Keine Ansicht passt zur Suche'
    );
  });

  it('leitet Facetten aus veröffentlichten Daten ab und setzt Suche und beide Filter zurück', async () => {
    const fixture = await mount(async () => [
      { ...VIEW, ageCohorts: [' Kinder ', 'Kinder'], lifeSituations: ['Aufwachsen'] },
      {
        ...VIEW,
        id: 'andere',
        question: 'Andere Frage?',
        ageCohorts: ['Erwachsene'],
        lifeSituations: ['Aufwachsen'],
      },
      { ...VIEW, id: 'ohne', topicField: '', question: 'Ohne Zuordnung?' },
      { ...VIEW, id: 'entwurf', published: false, ageCohorts: ['Geheim'] },
    ]);
    await settle(fixture);
    expect(button(fixture, 'Kinder').querySelector('span')?.textContent?.trim()).toBe('Kinder');
    expect(button(fixture, 'Kinder').querySelector('.count')?.textContent?.trim()).toBe('1');
    expect(fixture.nativeElement.textContent).not.toContain('Geheim');
    expect(fixture.nativeElement.textContent).toContain('Weitere Fragen');
    button(fixture, 'Kinder').click();
    button(fixture, 'Erwachsene').click();
    button(fixture, 'Aufwachsen').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.cards li')).toHaveLength(2);
    const input = search(fixture, 'Armutsrisiko');
    expect(fixture.nativeElement.querySelectorAll('.cards li')).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('a.knopf').getAttribute('href')).toBe(
      '/ansicht/kinderarmut'
    );
    const reset = button(fixture, 'zurücksetzen');
    reset.focus();
    reset.click();
    fixture.detectChanges();
    expect(input.value).toBe('');
    expect(input.ownerDocument.activeElement).toBe(input);
    expect(fixture.nativeElement.querySelectorAll('[aria-pressed="true"]')).toHaveLength(0);
    expect(fixture.nativeElement.querySelectorAll('.cards li')).toHaveLength(3);
  });

  it('gruppiert und filtert nach KomMonitor-Themenfeldern und erhält Lebenslage und Suche', async () => {
    const topics: Topic[] = [
      {
        id: 'bev',
        name: 'Bevölkerung',
        resource: 'indicator',
        children: [{ id: 'alt', name: 'Altersgruppen', resource: 'indicator', children: [] }],
      },
      { id: 'bil', name: 'Bildung', resource: 'indicator', children: [] },
      { id: 'soz', name: 'Sozioökonomische Lage', resource: 'indicator', children: [] },
    ];
    const indicators = [
      { id: 'i80', name: 'Anteil ab 80', topicId: 'alt' },
      { id: 'iarm', name: 'Existenzsicherung', topicId: 'soz' },
    ] as Indicator[];
    const fixture = await mount(
      async () => [
        { ...VIEW, leadIndicatorId: 'iarm', lifeSituations: ['Aufwachsen'] },
        {
          ...VIEW,
          id: 'alter',
          question: 'Ältere Menschen?',
          topicField: 'Alter & Pflege',
          leadIndicatorId: 'i80',
          lifeSituations: ['Älter werden'],
        },
        { ...VIEW, id: 'ohne', question: 'Weitere Frage?', leadIndicatorId: 'unbekannt' },
        { ...VIEW, id: 'entwurf', published: false, leadIndicatorId: 'i80' },
      ],
      { topics: async () => topics, indicators: async () => indicators }
    );
    await settle(fixture);
    const headings = () =>
      Array.from(fixture.nativeElement.querySelectorAll('.topic-field h2')).map((element) =>
        (element as HTMLElement).textContent?.replace(/\s+/g, ' ').trim()
      );
    const status = fixture.nativeElement.querySelector('[role="status"]');
    expect(headings()).toEqual(['Bevölkerung 1', 'Sozioökonomische Lage 1', 'Weitere Fragen 1']);
    expect(fixture.nativeElement.textContent).not.toContain('Bildung');
    const legends = Array.from(fixture.nativeElement.querySelectorAll('legend')).map((element) =>
      (element as HTMLElement).textContent?.trim()
    );
    expect(legends).toEqual(['Themenfeld', 'Lebenslage']);
    button(fixture, 'Sozioökonomische Lage').click();
    fixture.detectChanges();
    expect(headings()).toEqual(['Sozioökonomische Lage 1']);
    expect(status.textContent).toContain('1 von 3 Ansichten');
    button(fixture, 'Bevölkerung').click();
    fixture.detectChanges();
    expect(headings()).toEqual(['Bevölkerung 1', 'Sozioökonomische Lage 1']);
    button(fixture, 'Älter werden').click();
    fixture.detectChanges();
    expect(headings()).toEqual(['Bevölkerung 1']);
    button(fixture, 'zurücksetzen').click();
    fixture.detectChanges();
    search(fixture, 'sozioökonomisch');
    expect(headings()).toEqual(['Sozioökonomische Lage 1']);
  });

  it('öffnet jeweils eine Auswahl und schließt per Außenklick und Escape mit Fokusrückgabe', async () => {
    const fixture = await mount(async () => [
      { ...VIEW, ageCohorts: ['Kinder'], lifeSituations: ['Aufwachsen'] },
    ]);
    await settle(fixture);
    const root: HTMLElement = fixture.nativeElement;
    const cohort = root.querySelector<HTMLButtonElement>('#facet-trigger-cohort')!;
    const situation = root.querySelector<HTMLButtonElement>('#facet-trigger-situation')!;
    const panel = (key: string) => root.querySelector<HTMLElement>(`#facet-panel-${key}`)!;
    expect(root.querySelectorAll('.facet-trigger')).toHaveLength(3);
    expect(root.querySelectorAll('.facet-panel:not([hidden])')).toHaveLength(0);
    cohort.click();
    fixture.detectChanges();
    expect(cohort.getAttribute('aria-expanded')).toBe('true');
    expect(panel('cohort').hidden).toBe(false);
    situation.click();
    fixture.detectChanges();
    expect(panel('cohort').hidden).toBe(true);
    expect(panel('situation').hidden).toBe(false);
    const option = panel('situation').querySelector<HTMLButtonElement>('button')!;
    option.focus();
    option.click();
    fixture.detectChanges();
    expect(panel('situation').hidden).toBe(false);
    expect(option.getAttribute('aria-pressed')).toBe('true');
    option.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(panel('situation').hidden).toBe(true);
    expect(document.activeElement).toBe(situation);
    cohort.click();
    fixture.detectChanges();
    document.body.click();
    fixture.detectChanges();
    expect(panel('cohort').hidden).toBe(true);
    cohort.click();
    fixture.detectChanges();
    cohort.click();
    fixture.detectChanges();
    expect(panel('cohort').hidden).toBe(true);
  });

  it('zeigt aktive Mehrfachfilter und entfernt einzelne Werte ohne andere Gruppen zu ändern', async () => {
    const fixture = await mount(async () => [
      { ...VIEW, ageCohorts: ['Kinder'], lifeSituations: ['Aufwachsen'] },
      { ...VIEW, id: 'andere', ageCohorts: ['Erwachsene'], lifeSituations: ['Aufwachsen'] },
      { ...VIEW, id: 'ohne', ageCohorts: [], lifeSituations: [] },
    ]);
    await settle(fixture);
    const root: HTMLElement = fixture.nativeElement;
    const cohort = root.querySelector<HTMLButtonElement>('#facet-trigger-cohort')!;
    cohort.click();
    fixture.detectChanges();
    button(fixture, 'Kinder').click();
    button(fixture, 'Erwachsene').click();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('#facet-trigger-situation')!.click();
    fixture.detectChanges();
    button(fixture, 'Aufwachsen').click();
    fixture.detectChanges();
    expect(cohort.querySelector('.selection-count')?.textContent?.trim()).toBe('2');
    expect(root.querySelectorAll('.selected-filter')).toHaveLength(3);
    expect(root.querySelectorAll('.cards li')).toHaveLength(2);
    const remove = root.querySelector<HTMLButtonElement>(
      '[aria-label="Zielgruppe Kinder entfernen"]'
    )!;
    expect(remove.querySelector('.remove-mark')).not.toBeNull();
    expect(remove.textContent).not.toContain('?');
    remove.focus();
    remove.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(cohort);
    expect(cohort.querySelector('.selection-count')?.textContent?.trim()).toBe('1');
    expect(root.querySelectorAll('.selected-filter')).toHaveLength(2);
    expect(root.querySelectorAll('.cards li')).toHaveLength(1);
    button(fixture, 'zurücksetzen').click();
    fixture.detectChanges();
    expect(root.querySelectorAll('.selected-filter')).toHaveLength(0);
    expect(root.querySelectorAll('.facet-panel:not([hidden])')).toHaveLength(0);
    expect(root.querySelectorAll('.cards li')).toHaveLength(3);
  });

  it('bietet in jeder Filtergruppe nur Werte an, die zu den anderen Auswahlen passen', async () => {
    const fixture = await mount(async () => [
      { ...VIEW, ageCohorts: ['Kinder'], lifeSituations: ['Aufwachsen'] },
      { ...VIEW, id: 'kita', ageCohorts: ['Kinder'], lifeSituations: ['Aufwachsen'] },
      { ...VIEW, id: 'alter', ageCohorts: ['Ältere'], lifeSituations: ['Älter werden'] },
    ]);
    await settle(fixture);
    const root: HTMLElement = fixture.nativeElement;
    const chips = (group: string) => [
      ...root.querySelectorAll<HTMLButtonElement>(`#facet-panel-${group} button`),
    ];
    const options = (group: string) => chips(group).map((chip) => chip.getAttribute('aria-label'));
    const pick = (group: string, value: string) => {
      chips(group)
        .find((chip) => chip.textContent!.includes(value))!
        .click();
      fixture.detectChanges();
    };
    pick('cohort', 'Kinder');
    expect(options('cohort')).toEqual(['Ältere, 1 Ansichten', 'Kinder, 2 Ansichten']);
    expect(options('situation')).toEqual(['Aufwachsen, 2 Ansichten']);
    pick('situation', 'Aufwachsen');
    expect(options('cohort')).toEqual(['Kinder, 2 Ansichten']);
    expect(root.querySelectorAll('.cards li')).toHaveLength(2);
    pick('cohort', 'Kinder');
    expect(options('cohort')).toEqual(['Kinder, 2 Ansichten']);
    expect(options('situation')).toEqual(['Älter werden, 1 Ansichten', 'Aufwachsen, 2 Ansichten']);
  });

  it('behält eine gewählte Zielgruppe ohne passende Ansicht zum Abwählen mit 0', async () => {
    const fixture = await mount(async () => [
      { ...VIEW, ageCohorts: ['Kinder'], lifeSituations: ['Aufwachsen'] },
      { ...VIEW, id: 'alter', ageCohorts: ['Ältere'], lifeSituations: ['Älter werden'] },
    ]);
    await settle(fixture);
    const root: HTMLElement = fixture.nativeElement;
    const chip = (group: string, value: string) =>
      [...root.querySelectorAll<HTMLButtonElement>(`#facet-panel-${group} button`)].find((b) =>
        b.textContent!.includes(value)
      );
    chip('cohort', 'Kinder')!.click();
    fixture.detectChanges();
    chip('cohort', 'Ältere')!.click();
    fixture.detectChanges();
    chip('situation', 'Aufwachsen')!.click();
    fixture.detectChanges();
    expect(chip('cohort', 'Ältere')!.getAttribute('aria-label')).toBe('Ältere, 0 Ansichten');
    expect(chip('cohort', 'Ältere')!.getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelectorAll('.cards li')).toHaveLength(1);
  });
  it('zeigt die Ansichten auch ohne erreichbaren Themenbaum, dann unter Weitere Fragen', async () => {
    const fixture = await mount(async () => [VIEW], {
      topics: () => Promise.reject(new Error('Ausfall')),
      indicators: async () => [],
    });
    await settle(fixture);
    expect(fixture.nativeElement.querySelectorAll('.cards li')).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('.topic-field h2').textContent).toContain(
      'Weitere Fragen'
    );
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent.trim()).toBe('');
  });

  it('bietet Zurücksetzen auch bei reiner Suche ohne Facetten an', async () => {
    const fixture = await mount(async () => [VIEW]);
    await settle(fixture);
    search(fixture, 'unbekannt');
    button(fixture, 'zurücksetzen').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.cards li')).toHaveLength(1);
  });

  it('fängt asynchrone Fehler ab und liest beim Retry einen frischen Katalog', async () => {
    let resolve!: (views: TopicView[]) => void;
    const all = jest
      .fn()
      .mockRejectedValueOnce(new Error('Ausfall'))
      .mockImplementationOnce(
        () =>
          new Promise<TopicView[]>((done) => {
            resolve = done;
          })
      );
    const fixture = await mount(all);
    await settle(fixture);
    const alert = fixture.nativeElement.querySelector('[role="alert"]');
    expect(alert.textContent).toContain('konnten nicht geladen werden');
    const retry = button(fixture, 'Erneut laden');
    retry.focus();
    retry.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBe(alert);
    expect(retry.getAttribute('aria-disabled')).toBe('true');
    retry.click();
    expect(all).toHaveBeenCalledTimes(2);
    expect(retry.ownerDocument.activeElement).toBe(retry);
    resolve([
      { ...VIEW, id: 'frisch', question: 'Frische Frage?', ageCohorts: ['Neue Zielgruppe'] },
    ]);
    await settle(fixture);
    expect(fixture.nativeElement.textContent).toContain('Frische Frage?');
    expect(button(fixture, 'Neue Zielgruppe')).toBeTruthy();
    expect(alert.textContent.trim()).toBe('');
    expect(fixture.nativeElement.querySelector('input').ownerDocument.activeElement).toBe(
      fixture.nativeElement.querySelector('input')
    );
  });

  it('behandelt auch einen synchronen Storefehler und einen erneut gescheiterten Retry', async () => {
    const all = jest.fn().mockImplementation(() => {
      throw new Error('Ausfall');
    });
    const fixture = await mount(all);
    await settle(fixture);
    button(fixture, 'Erneut laden').click();
    await settle(fixture);
    expect(all).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'konnten nicht geladen werden'
    );
  });

  it('verweist auf eine Adresse, die es als Route gibt', async () => {
    TestBed.configureTestingModule({
      deferBlockBehavior: DeferBlockBehavior.Manual,
      imports: [Overview],
      providers: [
        provideRouter(routes),
        { provide: VIEW_STORE, useValue: STORE },
        {
          provide: DATA_MANAGEMENT,
          useValue: { topics: async () => [], indicators: async () => [] },
        },
      ],
    });

    const fixture = TestBed.createComponent(Overview);
    fixture.detectChanges();
    // Store and KomMonitor topic tree load in parallel; let both settle.
    await new Promise((done) => setTimeout(done));
    await fixture.whenStable();
    fixture.detectChanges();

    const links: HTMLAnchorElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('a[href]')
    );
    const ziele = links.map((a) => a.getAttribute('href')).filter((h): h is string => !!h);
    expect(ziele.length).toBeGreaterThan(0);

    const pfade = routes.map((r) => r.path).filter((p): p is string => typeof p === 'string');
    for (const ziel of ziele) {
      const erstesStueck = ziel.replace(/^\//, '').split('/')[0] ?? '';
      const passt = pfade.some((p) => (p.split('/')[0] ?? '') === erstesStueck);
      expect({ ziel, passt }).toEqual({ ziel, passt: true });
    }
  });
});
