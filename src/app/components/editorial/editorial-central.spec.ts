import { Auth } from 'app/services/auth/auth.service';
import { Component, input, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DATA_MANAGEMENT, EDITORIAL_VIEW_STORE, TAG_CATALOG, VIEW_STORE } from 'app/app.providers';
import {
  EditorialViewStore,
  type DraftSnapshot,
} from 'app/services/view-store/editorial-view-store';
import { InstallationDefaults } from 'app/services/installation-defaults/installation-defaults.service';
import { TopicView } from 'app/components/topic-view/topic-view.component';
import type { TopicView as ViewModel } from 'app/models/topic-view.models';
import { Editorial } from './editorial.component';

@Component({ selector: 'app-topic-view', template: '' })
class PreviewStub {
  readonly preview = input(false);
  readonly previewExport = input(false);
  readonly pdfExportContext = () => null;
  readonly authorizeExport = input<() => Promise<void>>(async () => {});
  readonly blockLayout = input<unknown>();
  readonly view = input.required<ViewModel>();
  readonly data = input.required<unknown>();
  readonly displayRevision = input(0);
  readonly designOrganization = input<string>();
  readonly discardUnavailableData = jest.fn();
}
const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const revision = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const next = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const snapshot: DraftSnapshot = {
  id,
  revision,
  ownerId: 'synthetic',
  permissions: [],
  publication: { version: 2, desiredPublic: false, snapshot: null },
  content: {
    schemaVersion: 1,
    id,
    published: false,
    isPublic: false,
    question: 'Serverfrage',
    topicField: '',
    teaser: '',
    leadIndicator: '',
    keyStatement: '',
    interpretation: '',
    caveat: '',
    owner: '',
    ownerMail: '',
    lastReviewed: '',
  },
};
const response = (body: unknown, status = 200) =>
  ({
    status,
    headers: { get: () => 'application/json' },
    json: async () => body,
  }) as unknown as Response;

describe('Zentrale Entwürfe im bestehenden Editor', () => {
  const organizations = signal<string[]>(['Kreis.mit.Punkt']);
  const globalAdmin = signal(false);
  const accessEpoch = signal(0);
  let fixture: ComponentFixture<Editorial>;
  let host: HTMLElement;
  let send: jest.Mock;
  let local: { all: jest.Mock; save: jest.Mock; remove: jest.Mock; reset: jest.Mock };
  const render = async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const button = (text: string) => {
    const button = Array.from(host.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === text
    );
    if (!button) throw Error(`Button missing ${text}`);
    return button;
  };
  const click = async (text: string) => {
    button(text).click();
    await render();
    if (text === 'Veröffentlichen' && fixture.componentInstance['pendingPublication']()) {
      button('Jetzt veröffentlichen').click();
      await render();
    }
  };
  const enter = async (value: string) => {
    const field = host.querySelector<HTMLInputElement>('[name="frage"]')!;
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await render();
  };
  const value = () => host.querySelector<HTMLInputElement>('[name="frage"]')!.value;
  beforeEach(async () => {
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: jest.fn(() => 'blob:synthetic-image'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: jest.fn() });
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true,
      value: jest.fn(function (this: HTMLDialogElement) {
        this.setAttribute('open', '');
      }),
    });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      configurable: true,
      value: jest.fn(function (this: HTMLDialogElement) {
        this.removeAttribute('open');
      }),
    });

    localStorage.clear();
    organizations.set(['Kreis.mit.Punkt']);
    globalAdmin.set(false);
    accessEpoch.set(0);
    send = jest.fn().mockResolvedValue(response([snapshot]));
    local = { all: jest.fn(), save: jest.fn(), remove: jest.fn(), reset: jest.fn() };
    TestBed.configureTestingModule({
      imports: [Editorial],
      providers: [
        {
          provide: Auth,
          useValue: {
            ownerOrganizations: organizations,
            globalAdmin,
            accessEpoch,
            requireEditorSession: jest.fn().mockResolvedValue(undefined),
          },
        },
        provideRouter([]),
        {
          provide: EDITORIAL_VIEW_STORE,
          useValue: new EditorialViewStore(
            'https://synthetic.example/api/topic-views',
            {
              token: async () => 'synthetic-token',
              requireEditorSession: async () => {},
            },
            send
          ),
        },
        { provide: VIEW_STORE, useValue: local },
        { provide: InstallationDefaults, useValue: { spatialLevel: async () => null } },
        {
          provide: DATA_MANAGEMENT,
          useValue: {
            dataset: async () => ({
              indicator: {
                id: 'indicator',
                name: 'Indikator',
                unit: '%',
                interpretation: '',
                decimals: 0,
                years: [2025],
                spatialLevels: ['Stadtteile'],
                regionalReferenceValues: [{ referenceDate: '2025-01-01', regionalAverage: 1 }],
              },
              spatialLevel: { id: 'level', name: 'Stadtteile' },
              rows: [
                {
                  area: { id: 'area', name: 'Bewusstes Gebiet' },
                  values: [{ year: 2025, value: 1 }],
                },
              ],
            }),
            indicators: async () => [
              {
                id: 'indicator',
                name: 'Indikator',
                topicId: 'education',
                unit: '%',
                interpretation: '',
                decimals: 0,
                years: [2025],
                spatialLevels: ['Stadtteile'],
                regionalReferenceValues: [{ referenceDate: '2025-01-01', regionalAverage: 1 }],
              },
            ],
            spatialLevels: async () => [{ id: 'level', name: 'Stadtteile' }],
            georesources: async () => [],
            topics: async () => [
              { id: 'education', name: 'Bildung', resource: 'indicator', children: [] },
            ],
          },
        },
        {
          provide: TAG_CATALOG,
          useValue: { all: async () => ({ ageCohorts: [], lifeSituations: [], topicFields: [] }) },
        },
      ],
    }).overrideComponent(Editorial, {
      remove: { imports: [TopicView] },
      add: { imports: [PreviewStub] },
    });
    fixture = TestBed.createComponent(Editorial);
    host = fixture.nativeElement;
    await render();
  });
  afterEach(() => {
    localStorage.clear();
    jest.restoreAllMocks();
  });

  it('sperrt Bestätigung, Hinzufügen und Undo nach Rechtewechsel ohne Layoutmutation oder Schreibrequest', async () => {
    await click('Bearbeiten');
    fixture.componentInstance['guidedStep'].set(3);
    await render();
    fixture.componentInstance['toggleBlock']('media');
    fixture.componentInstance['resolveBlockRemoval']('discard');
    fixture.componentInstance['setBlockWidth']('map', 12);
    fixture.componentInstance['toggleBlock']('map');
    await render();
    const draft = fixture.componentInstance['draft']();
    const calls = send.mock.calls.length;
    accessEpoch.set(1);
    await render();
    fixture.componentInstance['resolveBlockRemoval']('discard');
    fixture.componentInstance['toggleBlock']('media');
    fixture.componentInstance['undoBlockChange']();
    await render();
    expect(fixture.componentInstance['draft']()).toBe(draft);
    expect(fixture.componentInstance['canUndoLayout']()).toBe(true);
    expect(host.querySelector('dialog')).toBeNull();
    expect(host.querySelector<HTMLButtonElement>('.block-footer button')?.disabled).toBe(true);
    expect(send).toHaveBeenCalledTimes(calls);
  });

  it.each([false, true])(
    'zeigt die tatsächlich veröffentlichte Sichtbarkeit trotz abweichendem Entwurf, öffentlich %s',
    async (isPublic) => {
      const release = {
        ...snapshot,
        revision: next,
        publication: {
          version: 2,
          desiredPublic: !isPublic,
          snapshot: {
            revision,
            content: { ...snapshot.content, published: true, isPublic },
          },
        },
      };
      send.mockResolvedValueOnce(response([release]));
      await click('Zentrale Liste aktualisieren');
      const audience = isPublic
        ? 'Öffentlich, ohne Anmeldung'
        : 'Organisation, Anmeldung erforderlich';
      expect(host.querySelector('tbody tr')?.textContent).toContain(audience);
      await click('Bearbeiten');
      expect(host.querySelector('.editing-status')?.textContent).toContain(audience);
      expect(fixture.componentInstance['draft']()?.isPublic).toBe(!isPublic);
      fixture.componentInstance['setVisibility'](isPublic);
      await render();
      expect(host.querySelector('.editing-status')?.textContent).toContain(audience);
      expect(send.mock.calls.filter((call) => call[1].method !== 'GET')).toHaveLength(0);
    }
  );

  it.each([false, true])(
    'verwirft die veröffentlichte Zielgruppe nach Rechtewechsel bei abweichendem Entwurf, öffentlich %s',
    async (isPublic) => {
      send.mockResolvedValueOnce(
        response([
          {
            ...snapshot,
            revision: next,
            publication: {
              version: 2,
              desiredPublic: !isPublic,
              snapshot: {
                revision,
                content: { ...snapshot.content, published: true, isPublic },
              },
            },
          },
        ])
      );
      await click('Zentrale Liste aktualisieren');
      await click('Bearbeiten');
      expect(host.querySelector('.editing-status')?.textContent).toContain(
        isPublic ? 'Öffentlich, ohne Anmeldung' : 'Organisation, Anmeldung erforderlich'
      );
      const draft = fixture.componentInstance['draft']();
      expect(draft?.isPublic).toBe(!isPublic);

      accessEpoch.update((epoch) => epoch + 1);
      await render();

      expect(fixture.componentInstance['draft']()).toBe(draft);
      expect(host.querySelector('.editing-status')?.textContent).not.toContain(
        'Öffentlich, ohne Anmeldung'
      );
      expect(host.querySelector('.editing-status')?.textContent).not.toContain(
        'Organisation, Anmeldung erforderlich'
      );
      expect(send.mock.calls.filter((call) => call[1].method !== 'GET')).toHaveLength(0);
    }
  );

  it.each([false, true])(
    'zeigt die Sichtbarkeit fremder veröffentlichter Leseransichten, öffentlich %s',
    async (isPublic) => {
      local.all.mockResolvedValue([{ ...snapshot.content, id: next, published: true, isPublic }]);
      await click('Zentrale Liste aktualisieren');
      const rows = [...host.querySelectorAll('tbody tr')];
      expect(rows[0].textContent).not.toContain('Anmeldung');
      expect(rows[1].textContent).toContain(
        isPublic ? 'Öffentlich, ohne Anmeldung' : 'Organisation, Anmeldung erforderlich'
      );
      expect(rows[1].querySelectorAll('button')).toHaveLength(0);
    }
  );

  it('erklärt beim Auswählen der Sichtbarkeit die Anmeldung und die erneute Veröffentlichung', async () => {
    await readyToPublish();
    const fieldset = host.querySelector('app-visibility-choice fieldset')!;
    const hint = host.querySelector('#visibility-help')!;
    expect(fieldset.getAttribute('aria-describedby')).toBe(hint?.id);
    expect(hint?.textContent).toContain('Organisation erfordert eine Anmeldung');
    expect(hint?.textContent).toContain('Öffentlich ist ohne Anmeldung sichtbar');
    expect(hint?.textContent).toContain('erst nach dem Veröffentlichen');
  });

  it('kennzeichnet gespeicherte Entwurfsänderungen getrennt von der veröffentlichten Frage', async () => {
    const release: DraftSnapshot = {
      ...snapshot,
      publication: {
        version: 2,
        desiredPublic: true,
        snapshot: {
          revision,
          content: {
            ...snapshot.content,
            question: 'Alte veröffentlichte Frage',
            published: true,
            isPublic: true,
          },
        },
      },
    };
    send.mockResolvedValueOnce(
      response([
        { ...release, content: { ...snapshot.content, question: 'Alte veröffentlichte Frage' } },
      ])
    );
    await fixture.componentInstance['refreshList']();
    await render();
    expect(host.querySelector('.state')?.textContent?.trim()).toBe('Veröffentlicht');
    await click('Bearbeiten');
    await enter('Neue Frage nur im Entwurf');
    send.mockImplementationOnce((_url: string, options: RequestInit) =>
      Promise.resolve(
        response({
          ...release,
          revision: next,
          content: JSON.parse(options.body as string).content,
        })
      )
    );
    await click('Entwurf speichern');
    const row = host.querySelector('tbody tr')!;
    expect(row.querySelector('.state')?.textContent?.trim()).toBe(
      'Veröffentlicht, Entwurfsänderungen'
    );
    expect(row.querySelector('th')?.textContent).toContain('Neue Frage nur im Entwurf');
    expect(row.querySelector('th')?.textContent).toContain('Veröffentlichte Frage');
    expect(row.querySelector('th')?.textContent).toContain('Alte veröffentlichte Frage');
    expect(row.querySelector('a')?.getAttribute('href')).toContain(id);
    await click('Bearbeiten');
    expect(value()).toBe('Neue Frage nur im Entwurf');
  });

  it('verwendet die Entwurfsmarkierung für unveröffentlichte zentrale Ansichten', () => {
    expect(host.querySelector('.state')?.classList.contains('entwurf')).toBe(true);
  });

  it('opens an editable direct link once and preserves later input', async () => {
    fixture.componentRef.setInput('bearbeiten', id);
    await render();
    expect(value()).toBe('Serverfrage');
    await enter('Changed input');
    await (fixture.componentInstance as unknown as { refreshList(): Promise<void> }).refreshList();
    await render();
    expect(value()).toBe('Changed input');
  });

  it('does not open another organization through the direct edit link', async () => {
    fixture.componentRef.setInput('bearbeiten', next);
    await render();
    expect(host.querySelector('[name="frage"]')).toBeNull();
  });

  it('zeigt veröffentlichte fremde Ansichten ohne Schreibaktionen in der Verwaltung', async () => {
    const published = {
      ...snapshot.content,
      id: next,
      question: 'Öffentliche fremde Ansicht',
      published: true,
    };
    local.all.mockResolvedValue([published, snapshot.content]);
    await click('Zentrale Liste aktualisieren');
    const rows = Array.from(host.querySelectorAll('tbody tr'));
    const other = rows.find((row) => row.textContent?.includes(published.question))!;
    expect(other).toBeDefined();
    expect(other.textContent).toContain('Andere Organisation, nur ansehen');
    expect(other.querySelectorAll('button')).toHaveLength(0);
    expect(other.querySelector('a')?.getAttribute('href')).toBe('/ansicht/' + next);
    expect(rows.filter((row) => row.textContent?.includes('Serverfrage'))).toHaveLength(1);
  });

  it.each([{ candidates: [] }, { candidates: ['Kreis'] }])(
    'verlangt als globaler Admin eine freie explizite Organisation bei $candidates',
    async ({ candidates }) => {
      organizations.set(candidates);
      globalAdmin.set(true);
      await render();
      expect(host.textContent).not.toContain('Ihrem Konto ist keine Organisation');
      expect(button('Neue Themenansicht').disabled).toBe(false);
      await click('Neue Themenansicht');
      expect(button('Entwurf speichern').disabled).toBe(true);
      const field = host.querySelector<HTMLInputElement>('input[name="ownerOrganization"]');
      expect(field).not.toBeNull();
      expect(host.querySelector('label[for="owner-organization"]')?.textContent).toContain(
        'Eigentümerorganisation'
      );
      field!.value = '   ';
      field!.dispatchEvent(new Event('input', { bubbles: true }));
      await render();
      expect(button('Entwurf speichern').disabled).toBe(true);
      field!.value = 'Andere Organisation';
      field!.dispatchEvent(new Event('input', { bubbles: true }));
      await render();
      expect(button('Entwurf speichern').disabled).toBe(false);
      send.mockResolvedValueOnce(response(snapshot, 201));
      await click('Entwurf speichern');
      const body = JSON.parse(send.mock.calls.at(-1)[1].body);
      expect(body.ownerOrganization).toBe('Andere Organisation');
      expect(body.content.ownerOrganization).toBeUndefined();
    }
  );

  it('sendet bei einem Kandidaten die Eigentümerorganisation neben content', async () => {
    await click('Neue Themenansicht');
    await enter('Neue Frage');
    send.mockResolvedValueOnce(response(snapshot, 201));
    await click('Entwurf speichern');
    const body = JSON.parse(send.mock.calls.at(-1)[1].body);
    expect(body.ownerOrganization).toBe('Kreis.mit.Punkt');
    expect(body.content.ownerOrganization).toBeUndefined();
    expect(host.querySelector('[name="ownerOrganization"]')).toBeNull();
  });

  it('verlangt bei mehreren Kandidaten eine beschriftete Auswahl und sendet sie', async () => {
    organizations.set(['Kreis', 'Stadt']);
    await click('Neue Themenansicht');
    expect(button('Entwurf speichern').disabled).toBe(true);
    const field = host.querySelector<HTMLSelectElement>('[name="ownerOrganization"]');
    expect(field).not.toBeNull();
    expect(host.querySelector('label[for="owner-organization"]')?.textContent).toContain(
      'Eigentümerorganisation'
    );
    field!.value = 'Stadt';
    field!.dispatchEvent(new Event('change', { bubbles: true }));
    await render();
    send.mockResolvedValueOnce(response(snapshot, 201));
    await click('Entwurf speichern');
    expect(JSON.parse(send.mock.calls.at(-1)[1].body).ownerOrganization).toBe('Stadt');
  });

  it('sperrt ohne Kandidaten nur Neuanlage und erlaubt vorhandene Entwürfe', async () => {
    organizations.set([]);
    await render();
    expect(host.textContent).toContain(
      'Ihrem Konto ist keine Organisation zur Verwaltung zugeordnet'
    );
    expect(button('Neue Themenansicht').disabled).toBe(true);
    await click('Bearbeiten');
    expect(button('Entwurf speichern').disabled).toBe(false);
    send.mockResolvedValueOnce(response({ ...snapshot, revision: next }));
    await click('Entwurf speichern');
    expect(send.mock.calls.at(-1)[1].method).toBe('PUT');
  });

  it('zeigt die fehlende Eigentümerorganisation verständlich und erhält Eingaben', async () => {
    await click('Neue Themenansicht');
    await enter('Meine neue Frage');
    send.mockResolvedValueOnce(response({ error: { code: 'OWNER_ORGANIZATION_REQUIRED' } }, 400));
    await click('Entwurf speichern');
    expect(host.textContent).toContain('Wählen Sie eine Eigentümerorganisation');
    expect(value()).toBe('Meine neue Frage');
    expect(button('Entwurf speichern').disabled).toBe(false);
  });

  it('lists protected drafts with the published reader and without reset actions', async () => {
    expect(local.all).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain('Zentraler Entwurf');
    expect(host.textContent).not.toContain('Zurücksetzen');
    await click('Bearbeiten');
    expect(host.textContent).toContain('Prüfen und veröffentlichen');
    expect(host.textContent).not.toContain('Bearbeiteten Stand sichern');
  });

  it('retains the opened revision after explicit list refresh; 409 retains input and blocks retry', async () => {
    await click('Bearbeiten');
    await enter('Meine ungespeicherten Eingaben');
    send.mockResolvedValueOnce(response([{ ...snapshot, revision: next }]));
    await fixture.componentInstance['refreshList']();
    send.mockResolvedValueOnce(response({ error: { code: 'CONFLICT' } }, 409));
    await click('Entwurf speichern');
    expect(JSON.parse(send.mock.calls.at(-1)[1].body).expectedRevision).toBe(revision);
    expect(value()).toBe('Meine ungespeicherten Eingaben');
    expect(host.textContent).toContain('inzwischen geändert');
    expect(button('Entwurf speichern').disabled).toBe(true);
    expect(local.save).not.toHaveBeenCalled();
  });

  it.each(['network', '503'])(
    'blocks uncertain create after %s and preserves inputs',
    async (failure) => {
      await click('Neue Themenansicht');
      await enter('Noch nicht bestätigte Anlage');
      if (failure === 'network') send.mockRejectedValueOnce(Error());
      else send.mockResolvedValueOnce(response({ error: { code: 'STORE_UNAVAILABLE' } }, 503));
      await click('Entwurf speichern');
      expect(value()).toBe('Noch nicht bestätigte Anlage');
      expect(host.textContent).toContain('bereits wirksam');
      expect(button('Entwurf speichern').disabled).toBe(true);
      const count = send.mock.calls.length;
      await click('Entwurf speichern');
      expect(send).toHaveBeenCalledTimes(count);
      expect(local.save).not.toHaveBeenCalled();
    }
  );

  it('adopts server id/revision after create and preserves newer input typed during the request', async () => {
    await click('Neue Themenansicht');
    await enter('Erster Stand');
    let resolve!: (response: Response) => void;
    send.mockImplementationOnce(
      () =>
        new Promise<Response>((done) => {
          resolve = done;
        })
    );
    button('Entwurf speichern').click();
    await render();
    await enter('Inzwischen weitergeschrieben');
    resolve(
      response({ ...snapshot, content: { ...snapshot.content, question: 'Erster Stand' } }, 201)
    );
    await render();
    expect(value()).toBe('Inzwischen weitergeschrieben');
    send.mockResolvedValueOnce(response({ ...snapshot, revision: next }));
    await click('Entwurf speichern');
    const [url, options] = send.mock.calls.at(-1);
    expect(url).toContain(id);
    expect(options.method).toBe('PUT');
    expect(JSON.parse(options.body)).toMatchObject({
      expectedRevision: revision,
      content: { id, question: 'Inzwischen weitergeschrieben' },
    });
  });

  it('removes a deleted own view from both protected and public list caches', async () => {
    local.all.mockResolvedValue([{ ...snapshot.content, published: true }]);
    await click('Zentrale Liste aktualisieren');
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    send.mockResolvedValueOnce(response({ id, deleted: true }));
    const component = fixture.componentInstance as unknown as {
      remove(view: ViewModel): Promise<void>;
      managementViews(): ViewModel[];
    };
    await component.remove(snapshot.content);
    await render();
    expect(component.managementViews().some((view) => view.id === id)).toBe(false);
  });

  it('uses the listed revision for delete and never a fresh hidden read', async () => {
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    send.mockResolvedValueOnce(response({ id, deleted: true }));
    await click('Löschen');
    expect(send).toHaveBeenCalledTimes(2);
    expect(JSON.parse(send.mock.calls[1][1].body)).toEqual({ expectedRevision: revision });
    expect(send.mock.calls[1][1].method).toBe('DELETE');
  });
  it('veröffentlicht nach Bestätigung und erhält die Veröffentlichung beim Entwurfsspeichern', async () => {
    await click('Bearbeiten');
    const editor = fixture.componentInstance as unknown as {
      draft: ReturnType<typeof signal<ViewModel | null>>;
      changed: ReturnType<typeof signal<boolean>>;
    };
    editor.draft.update((v) => ({
      ...v!,
      topicField: 'Bildung',
      teaser: 'Anriss',
      leadIndicator: 'Indikator',
      leadIndicatorId: 'indicator',
      spatialLevel: 'Stadtteile',
      keyStatement: 'Aussage',
      owner: 'Stadt',
    }));
    editor.changed.set(true);
    send.mockImplementationOnce((_url: string, options: RequestInit) =>
      Promise.resolve(
        response({
          ...snapshot,
          revision: next,
          content: JSON.parse(options.body as string).content,
        })
      )
    );
    send.mockImplementationOnce(() =>
      Promise.resolve(
        response({
          ...snapshot,
          revision,
          content: { ...editor.draft()!, published: false, isPublic: false },
          publication: {
            version: 2,
            desiredPublic: false,
            snapshot: {
              revision,
              content: { ...editor.draft()!, published: true, isPublic: false },
            },
          },
        })
      )
    );
    await click('Entwurf speichern');
    expect(editor.draft()).toBeNull();
    await click('Bearbeiten');
    await click('5. Prüfen und veröffentlichen');
    await click('Veröffentlichen');
    expect(send.mock.calls.at(-1)[0]).toContain('/publication');
    expect(editor.draft()).toBeNull();
    await click('Bearbeiten');
    await click('5. Prüfen und veröffentlichen');
    expect(host.textContent).toContain(
      'Entwurfsänderungen werden erst nach erneuter Freigabe veröffentlicht'
    );
    expect(host.textContent).toContain('Link kopieren');
    send.mockImplementationOnce((_url: string, options: RequestInit) =>
      Promise.resolve(
        response({
          ...snapshot,
          revision: next,
          content: JSON.parse(options.body as string).content,
        })
      )
    );
    await click('Entwurf speichern');
    expect(JSON.parse(send.mock.calls.at(-1)[1].body).content).toMatchObject({
      published: false,
      isPublic: false,
    });
  });
  it('prüft vor der Veröffentlichung Pflichtfelder ohne Schreibversuch', async () => {
    await click('Bearbeiten');
    fixture.componentInstance['guidedStep'].set(4);
    await render();
    await click('Veröffentlichen');
    expect(send).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain('Die Kurzbeschreibung fehlt');
  });
  it('entfernt die Quelle beim Wechsel des Hauptindikators', async () => {
    await click('Bearbeiten');
    const editor = fixture.componentInstance as unknown as {
      draft: ReturnType<typeof signal<ViewModel | null>>;
      setLead(v: null): void;
    };
    editor.draft.update((v) => ({
      ...v!,
      timeSeriesSource: {
        kind: 'regional-reference',
        indicatorId: 'old',
        field: 'regionalSum',
        label: 'Gesamtstadt',
      },
    }));
    editor.setLead(null);
    expect(editor.draft()!.timeSeriesSource).toBeUndefined();
  });
  const readyToPublish = async () => {
    await click('Bearbeiten');
    const editor = fixture.componentInstance as unknown as {
      draft: ReturnType<typeof signal<ViewModel | null>>;
      changed: ReturnType<typeof signal<boolean>>;
    };
    editor.draft.update((v) => ({
      ...v!,
      topicField: 'Bildung',
      teaser: 'Anriss',
      leadIndicator: 'Indikator',
      leadIndicatorId: 'indicator',
      spatialLevel: 'Stadtteile',
      keyStatement: 'Aussage',
      owner: 'Stadt',
    }));
    editor.changed.set(false);
    await click('5. Prüfen und veröffentlichen');
    return editor;
  };
  const publishedResponse = (content: ViewModel, isPublic = false) => ({
    ...snapshot,
    revision: next,
    content: { ...content, id, published: false, isPublic: false, lastReviewed: '2026-10-30' },
    publication: {
      version: 2,
      desiredPublic: isPublic,
      snapshot: {
        revision: next,
        content: { ...content, id, published: true, isPublic, lastReviewed: '2026-10-30' },
      },
    },
  });
  it.each([false, true])(
    'kehrt nach erfolgreichem expliziten Speichern zur Themenverwaltung zurück, Freigabe %s',
    async (publish) => {
      await readyToPublish();
      document.body.append(host);
      const input = fixture.componentInstance['draft']()!;
      send.mockResolvedValueOnce(
        response(
          publish ? publishedResponse(input) : { ...snapshot, revision: next, content: input }
        )
      );
      await click(publish ? 'Veröffentlichen' : 'Entwurf speichern');
      expect(fixture.componentInstance['draft']()).toBeNull();
      expect(host.querySelector('.workbench')).toBeNull();
      expect(host.querySelector('.existing')).not.toBeNull();
      expect(host.querySelector('.confirmation')?.textContent).toContain(
        publish ? 'Veröffentlicht' : 'Entwurf gespeichert'
      );
      expect(document.activeElement).toBe(host.querySelector('.header h1'));
      expect(fixture.componentInstance.canLeave()).toBe(true);
    }
  );
  it('bestätigt die Zielgruppe erst abschließend und schreibt bei Abbruch nichts', async () => {
    await readyToPublish();
    fixture.componentInstance['setVisibility'](true);
    await render();
    button('Veröffentlichen').click();
    await render();
    expect(host.querySelector('dialog')?.textContent).toContain('Öffentlichkeit');
    expect(send).toHaveBeenCalledTimes(1);
    button('Abbrechen').click();
    await render();
    expect(fixture.componentInstance['pendingPublication']()).toBeNull();
    expect(fixture.componentInstance['draft']()?.isPublic).toBe(true);
    expect(fixture.componentInstance['changed']()).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('verwirft die Bestätigung bei einer späteren Inhaltsänderung ohne Schreibversuch', async () => {
    await readyToPublish();
    button('Veröffentlichen').click();
    await render();
    fixture.componentInstance['set']('question', 'Nach der Prüfung geändert');
    // Check the synchronous confirmation boundary before effects have dismissed the dialog.
    await fixture.componentInstance['confirmPublication']('save');
    await render();
    expect(send).toHaveBeenCalledTimes(1);
    expect(value()).toBe('Nach der Prüfung geändert');
    expect(fixture.componentInstance['changed']()).toBe(true);
  });
  it('veröffentlicht den bestätigten aktuellen Inhalt atomar und erhält neuere Eingaben', async () => {
    await readyToPublish();
    await enter('Bestätigter neuer Inhalt');
    fixture.componentInstance['setVisibility'](true);
    let finish!: (value: Response) => void;
    let sent!: ViewModel;
    send.mockImplementationOnce((_url: string, options: RequestInit) => {
      const body = JSON.parse(options.body as string);
      expect(body).toMatchObject({ expectedRevision: revision, published: true, isPublic: true });
      sent = body.content;
      return new Promise<Response>((resolve) => {
        finish = resolve;
      });
    });
    await click('Veröffentlichen');
    expect(sent.question).toBe('Bestätigter neuer Inhalt');
    expect(send).toHaveBeenCalledTimes(2);
    await enter('Während des Schreibens weiterbearbeitet');
    finish(response(publishedResponse(sent, true)));
    await render();
    expect(value()).toBe('Während des Schreibens weiterbearbeitet');
    expect(fixture.componentInstance['draft']()?.lastReviewed).toBe('2026-10-30');
    expect(fixture.componentInstance['draft']()?.published).toBe(true);
    expect(fixture.componentInstance['changed']()).toBe(true);
    expect(host.textContent).toContain('Neuere Änderungen sind noch ungespeichert');
  });
  it('legt neue Ansichten nach Bestätigung mit genau einem veröffentlichten Insert an', async () => {
    const ready = (await readyToPublish()).draft()!;
    await fixture.componentInstance['close']();
    await render();
    await click('Neue Themenansicht');
    fixture.componentInstance['systemStatement'].set(false);
    fixture.componentInstance['draft'].update((view) => ({
      ...ready,
      id: view!.id,
      question: 'Direkt neu veröffentlicht',
    }));
    fixture.componentInstance['guidedStep'].set(4);
    await render();
    expect(fixture.componentInstance['maengel']()).toEqual([]);
    send.mockImplementationOnce((_url: string, options: RequestInit) => {
      const body = JSON.parse(options.body as string);
      expect(body).toMatchObject({
        version: 2,
        published: true,
        ownerOrganization: 'Kreis.mit.Punkt',
      });
      expect(options.method).toBe('POST');
      return Promise.resolve(response(publishedResponse(body.content), 201));
    });
    await click('Veröffentlichen');
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][0]).not.toContain('/publication');
    expect(fixture.componentInstance['draft']()).toBeNull();
    expect(fixture.componentInstance['list']().some((view) => view.id === id)).toBe(true);
    expect(host.textContent).toContain('Veröffentlicht');
  });
  it.each([409, 503])(
    'erhält Eingaben bei Publikationsfehler %s und verhindert Wiederholung',
    async (status) => {
      await readyToPublish();
      send.mockResolvedValueOnce(
        response({ error: { code: status === 409 ? 'CONFLICT' : 'STORE_UNAVAILABLE' } }, status)
      );
      await click('Veröffentlichen');
      expect(value()).toBe('Serverfrage');
      expect(button('Veröffentlichen').disabled).toBe(true);
      const count = send.mock.calls.length;
      await click('Veröffentlichen');
      expect(send).toHaveBeenCalledTimes(count);
    }
  );
  it('schreibt bei doppelter Publikationsaktion nur einmal und verwirft eine Antwort nach Gruppenwechsel', async () => {
    await readyToPublish();
    let finish!: (response: Response) => void;
    send.mockImplementationOnce(
      () =>
        new Promise<Response>((done) => {
          finish = done;
        })
    );
    button('Veröffentlichen').click();
    button('Veröffentlichen').click();
    await render();
    button('Jetzt veröffentlichen').click();
    button('Jetzt veröffentlichen').click();
    await render();
    expect(send).toHaveBeenCalledTimes(2);
    accessEpoch.set(1);
    await render();
    finish(
      response({ ...snapshot, revision: next, content: { ...snapshot.content, published: true } })
    );
    await render();
    expect(host.textContent).toContain('Ihre Zugriffsrechte wurden geändert');
    expect(host.textContent).not.toContain('Veröffentlichung zurückziehen');
    expect(value()).toBe('Serverfrage');
  });
  it('übernimmt regionale und Gebietsquellen nur durch ausdrückliche Auswahl', async () => {
    const editor = (await readyToPublish()) as unknown as {
      draft: ReturnType<typeof signal<ViewModel | null>>;
      previewDataset: ReturnType<typeof signal<unknown>>;
      previewDataState: ReturnType<typeof signal<string>>;
      previewYear: ReturnType<typeof signal<number>>;
      setSourceKind(kind: string): void;
      setSourceArea(id: string): void;
    };
    editor.setSourceKind('regionalAverage');
    expect(editor.draft()!.timeSeriesSource).toEqual({
      kind: 'regional-reference',
      indicatorId: 'indicator',
      field: 'regionalAverage',
      label: 'Regionaler Durchschnitt',
    });
    editor.setSourceKind('area');
    expect(editor.draft()!.timeSeriesSource).toBeUndefined();
    editor.previewDataset.set({
      indicator: { id: 'indicator' },
      spatialLevel: { id: 'level', name: 'Stadtteile' },
      rows: [{ area: { id: 'area', name: 'Bewusstes Gebiet' } }],
    });
    editor.previewDataState.set('ready');
    editor.previewYear.set(2025);
    editor.setSourceArea('area');
    expect(editor.draft()!.timeSeriesSource).toEqual({
      kind: 'area',
      indicatorId: 'indicator',
      spatialLevelId: 'level',
      areaId: 'area',
      label: 'Bewusstes Gebiet',
    });
    // A prior dataset must not create a source after a context change, even before rendering.
    fixture.componentInstance['set']('year', 2024);
    editor.setSourceArea('area');
    expect(editor.draft()!.timeSeriesSource).toBeUndefined();
  });
  const upload = async (file: File) => {
    const input = host.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).not.toBeNull();
    Object.defineProperty(input!, 'files', { configurable: true, value: [file] });
    input!.dispatchEvent(new Event('change', { bubbles: true }));
    await render();
    if (fixture.componentInstance['selectedImage']()) {
      await fixture.componentInstance['confirmMedia']();
      await render();
    }
  };
  const openImage = async () => {
    await click('Bearbeiten');
    await click('Bild');
    fixture.componentInstance['setMedia']('caption', 'Beschriftung');
    fixture.componentInstance['setMedia']('altText', 'Beschreibung');
    await render();
  };
  it('widerruft lokale Bildadressen bei Ersatz, Entfernen und Zerstören ohne Upload', async () => {
    await openImage();
    const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
    const select = async (name: string) => {
      Object.defineProperty(input, 'files', {
        configurable: true,
        value: [new File(['png'], name, { type: 'image/png' })],
      });
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await render();
    };
    (URL.createObjectURL as jest.Mock)
      .mockReturnValueOnce('blob:first')
      .mockReturnValueOnce('blob:second')
      .mockReturnValueOnce('blob:third');
    await select('first.png');
    expect(host.querySelector('app-editor-media-preview img')?.getAttribute('src')).toBe(
      'blob:first'
    );
    await select('second.png');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:first');
    fixture.componentInstance['closeMediaEditor']();
    await render();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:second');
    await click('Bild');
    const nextInput = host.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(nextInput, 'files', {
      configurable: true,
      value: [new File(['png'], 'third.png', { type: 'image/png' })],
    });
    nextInput.dispatchEvent(new Event('change', { bubbles: true }));
    await render();
    fixture.destroy();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:third');
    expect(send).toHaveBeenCalledTimes(1);
  });
  const stageNewImage = async () => {
    await click('Neue Themenansicht');
    await click('Bild');
    const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File(['png'], 'new.png', { type: 'image/png' });
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.componentInstance['setMedia']('caption', 'Lokal beschriftet');
    fixture.componentInstance['setMedia']('altText', 'Lokale Beschreibung');
    await render();
    expect(send).toHaveBeenCalledTimes(1);
    expect(host.textContent).not.toContain('Ansicht zuerst als Entwurf speichern');
    expect(host.textContent).not.toContain('new.png');
    return file;
  };

  it('legt das Uploadziel erst bei Hinzufügen an und übernimmt genau ein Medium', async () => {
    await stageNewImage();
    send.mockImplementationOnce((_url: string, options: RequestInit) =>
      Promise.resolve(
        response(
          { ...snapshot, content: { ...JSON.parse(options.body as string).content, id } },
          201
        )
      )
    );
    send.mockResolvedValueOnce(
      response(
        {
          id: next,
          viewId: id,
          contentType: 'image/png',
          size: 3,
          createdAt: '2026-10-30T13:00:00Z',
        },
        201
      )
    );
    await fixture.componentInstance['confirmMedia']();
    await render();
    expect(JSON.parse(send.mock.calls[1][1].body).content.media).toBeUndefined();
    expect(send.mock.calls.filter((call) => call[1].method === 'POST')).toHaveLength(2);
    expect(fixture.componentInstance['draftHasServerSnapshot']()).toBe(true);
    expect(fixture.componentInstance['draft']()?.media).toMatchObject({
      caption: 'Lokal beschriftet',
      altText: 'Lokale Beschreibung',
      media: { kind: 'central', mediaId: next },
    });
    expect(fixture.componentInstance['mediaEditor']()).toBeNull();
    expect(fixture.componentInstance['changed']()).toBe(true);
    expect(host.querySelector('[data-added-media] app-central-image')).not.toBeNull();
    expect(host.querySelector('[aria-label="Medium entfernen"]')).not.toBeNull();
    expect(host.querySelector('[aria-label="Medieninhalt"] button')).toBeNull();
  });

  it('erhält Datei und Eingaben bei ungewisser Zielanlage und wiederholt sie nicht blind', async () => {
    const file = await stageNewImage();
    const before = fixture.componentInstance['draft']();
    const pending = fixture.componentInstance['mediaEditor']();
    send.mockRejectedValueOnce(new Error('synthetic connection lost'));
    await fixture.componentInstance['confirmMedia']();
    await render();
    expect(fixture.componentInstance['draft']()).toBe(before);
    expect(fixture.componentInstance['mediaEditor']()).toBe(pending);
    expect(fixture.componentInstance['selectedImage']()).toBe(file);
    expect(fixture.componentInstance['draftHasServerSnapshot']()).toBe(false);
    expect(fixture.componentInstance['centralIssue']()).toBe('unknown');
    await fixture.componentInstance['confirmMedia']();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('behält neue Texte während der Zielanlage und nutzt das angelegte Ziel nach Uploadfehler erneut', async () => {
    const file = await stageNewImage();
    let finish!: (response: Response) => void;
    send.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        })
    );
    const adding = fixture.componentInstance['confirmMedia']();
    await render();
    fixture.componentInstance['set']('question', 'Neuere Frage');
    send.mockResolvedValueOnce(response({}, 415));
    finish(response(snapshot, 201));
    await adding;
    await render();
    expect(fixture.componentInstance['draft']()?.question).toBe('Neuere Frage');
    expect(fixture.componentInstance['selectedImage']()).toBe(file);
    send.mockResolvedValueOnce(
      response(
        {
          id: next,
          viewId: id,
          contentType: 'image/png',
          size: 3,
          createdAt: '2026-10-30T13:00:00Z',
        },
        201
      )
    );
    await fixture.componentInstance['confirmMedia']();
    expect(
      send.mock.calls.filter(
        (call) => call[0].endsWith('/topic-views') && call[1].method === 'POST'
      )
    ).toHaveLength(1);
    expect(fixture.componentInstance['draft']()?.question).toBe('Neuere Frage');
    expect(fixture.componentInstance['draft']()?.media?.media?.mediaId).toBe(next);
  });

  it('übernimmt ein verspätetes Uploadziel nach Rechtewechsel nicht und erhält den lokalen Puffer', async () => {
    await click('Neue Themenansicht');
    await click('Bild');
    const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File(['png'], 'new.png', { type: 'image/png' });
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.componentInstance['setMedia']('caption', 'Lokal');
    fixture.componentInstance['setMedia']('altText', 'Beschreibung');
    await render();
    const pending = fixture.componentInstance['mediaEditor']();
    let finish!: (response: Response) => void;
    send.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        })
    );
    const saving = fixture.componentInstance['confirmMedia']();
    await render();
    accessEpoch.set(1);
    await render();
    finish(response(snapshot, 201));
    await saving;
    await render();
    expect(fixture.componentInstance['draftHasServerSnapshot']()).toBe(false);
    expect(fixture.componentInstance['centralIssue']()).toBe('conflict');
    expect(fixture.componentInstance['selectedImage']()).toBe(file);
    expect(fixture.componentInstance['mediaEditor']()).toBe(pending);
    await fixture.componentInstance['confirmMedia']();
    expect(send.mock.calls.filter((call) => call[1].method === 'POST')).toHaveLength(1);
    expect(fixture.componentInstance['draft']()?.media).toBeUndefined();
  });

  it.each(['uploading', 'saving', 'uploadUncertain', 'centralIssue'] as const)(
    'sperrt Dateiauswahl und direkte Auswahlevents während %s',
    async (state) => {
      await openImage();
      const before = fixture.componentInstance['draft']();
      const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
      if (state === 'centralIssue') fixture.componentInstance['centralIssue'].set('conflict');
      else fixture.componentInstance[state].set(true);
      await render();
      expect(input.disabled).toBe(true);
      Object.defineProperty(input, 'files', {
        configurable: true,
        value: [new File(['png'], 'blocked.png', { type: 'image/png' })],
      });
      fixture.componentInstance['selectImage']({ target: input } as unknown as Event);
      expect(fixture.componentInstance['selectedImage']()).toBeNull();
      expect(fixture.componentInstance['draft']()).toBe(before);
      expect(send.mock.calls.some((call) => call[1].method === 'POST')).toBe(false);
    }
  );

  it.each([
    new File(['svg'], 'x.svg', { type: 'image/svg+xml' }),
    new File([new Uint8Array(5242881)], 'x.png', { type: 'image/png' }),
  ])('rejects unsuitable image files before sending $name', async (file) => {
    await openImage();
    await upload(file);
    expect(send).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[data-upload-status]')!.textContent).toMatch(/PNG|5 MiB/);
  });
  it('prüft Texte vor Upload und lässt Datei und Draft bei Fehlern unverändert', async () => {
    await openImage();
    fixture.componentInstance['setMedia']('altText', '');
    const before = fixture.componentInstance['draft']();
    const file = new File(['png'], 'x.png', { type: 'image/png' });
    await upload(file);
    expect(send.mock.calls.filter((call) => call[1].method === 'POST')).toHaveLength(0);
    expect(fixture.componentInstance['draft']()).toBe(before);
    expect(fixture.componentInstance['selectedImage']()).toBe(file);
    expect(host.querySelector('#textalternative-error')).not.toBeNull();
    expect(host.querySelector('#quelle-error')).toBeNull();
    await click('Schließen');
    expect(fixture.componentInstance['draft']()).toBe(before);
  });

  it('stores the media reference in the block and marks it unsaved until explicit save', async () => {
    await openImage();
    const mediaId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    send.mockResolvedValueOnce(
      response(
        {
          id: mediaId,
          viewId: id,
          contentType: 'image/png',
          size: 3,
          createdAt: '2026-10-26T10:00:00Z',
        },
        201
      )
    );
    await upload(new File(['png'], 'x.png', { type: 'image/png' }));
    expect(host.textContent).toContain('Bild hochgeladen');
    send.mockImplementationOnce((_url: string, options: RequestInit) =>
      Promise.resolve(
        response({
          ...snapshot,
          revision: next,
          content: JSON.parse(options.body as string).content,
        })
      )
    );
    await click('Entwurf speichern');
    expect(JSON.parse(send.mock.calls.at(-1)[1].body).content.media.media).toEqual({
      kind: 'central',
      mediaId,
      contentType: 'image/png',
    });
    expect(fixture.componentInstance['draft']()).toBeNull();
    expect(host.textContent).toContain('Entwurf gespeichert');
  });
  it.each([401, 404, 409, 413, 415, 503])(
    'shows an actionable upload error for %s',
    async (status) => {
      await openImage();
      send.mockResolvedValueOnce(response({ code: 'MEDIA_LIMIT', message: 'untrusted' }, status));
      await upload(new File(['png'], 'x.png', { type: 'image/png' }));
      expect(
        host.querySelector('[data-upload-status]')!.textContent!.trim().length
      ).toBeGreaterThan(20);
      expect(host.querySelector('[data-upload-status]')!.textContent).not.toContain('untrusted');
      expect(send.mock.calls.filter((call) => call[1].method === 'POST')).toHaveLength(1);
      if (status === 503)
        expect(host.querySelector<HTMLInputElement>('input[type="file"]')!.disabled).toBe(true);
    }
  );
  it('removes a central reference without deleting a file needed by saved revisions', async () => {
    await openImage();
    send.mockResolvedValueOnce(
      response(
        {
          id: next,
          viewId: id,
          contentType: 'image/png',
          size: 3,
          createdAt: '2026-10-26T10:00:00Z',
        },
        201
      )
    );
    await upload(new File(['png'], 'x.png', { type: 'image/png' }));
    await click('Medium entfernen');
    send.mockResolvedValueOnce(response({ ...snapshot, revision: next }));
    await click('Entwurf speichern');
    expect(JSON.parse(send.mock.calls.at(-1)[1].body).content.media).toBeUndefined();
    expect(send.mock.calls.some((call) => call[1].method === 'DELETE')).toBe(false);
  });
  it('blocks blind upload retries after network uncertainty and preserves the old image', async () => {
    await openImage();
    send.mockRejectedValueOnce(Error('lost'));
    await upload(new File(['png'], 'x.png', { type: 'image/png' }));
    expect(host.querySelector('[data-upload-status]')!.textContent).toContain('ungewiss');
    expect(host.querySelector<HTMLInputElement>('input[type="file"]')!.disabled).toBe(true);
    await upload(new File(['png'], 'x.png', { type: 'image/png' }));
    expect(send.mock.calls.filter((call) => call[1].method === 'POST')).toHaveLength(1);
  });

  it('stages a local file without uploading or changing the view until confirmation', async () => {
    await openImage();
    const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [new File(['png'], 'x.png', { type: 'image/png' })],
    });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await render();
    expect(send).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance['draft']()?.media).toBeUndefined();
    expect(fixture.componentInstance['changed']()).toBe(false);
    expect(fixture.componentInstance['pendingMediaChanges']()).toBe(true);
    await click('Entwurf speichern');
    expect(send).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain('zuerst die Eingabe im Medienformular');
    await click('Schließen');
    expect(fixture.componentInstance['pendingMediaChanges']()).toBe(false);
    expect(fixture.componentInstance['selectedImage']()).toBeNull();
    expect(fixture.componentInstance['draft']()?.media).toBeUndefined();
  });

  it('keeps the existing medium after failed or uncertain replacement uploads', async () => {
    await click('Bearbeiten');
    const old = { source: '/old.png', caption: 'Alt', altText: 'Alt' };
    fixture.componentInstance['draft'].update((view) => ({ ...view!, media: old }));
    await render();
    fixture.componentInstance['editMedia']();
    await render();
    send.mockRejectedValueOnce(Error('lost'));
    await upload(new File(['png'], 'replacement.png', { type: 'image/png' }));
    expect(fixture.componentInstance['draft']()?.media).toEqual(old);
    expect(fixture.componentInstance['uploadUncertain']()).toBe(true);
    await click('Schließen');
    expect(fixture.componentInstance['draft']()?.media).toEqual(old);
    expect(fixture.componentInstance['uploadUncertain']()).toBe(true);
    expect(send.mock.calls.filter((call) => call[1].method === 'POST')).toHaveLength(1);
  });

  it('keeps the staged upload protected until confirmation completes and ignores it after a rights change', async () => {
    await openImage();
    const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [new File(['png'], 'x.png', { type: 'image/png' })],
    });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    let finish!: (value: Response) => void;
    send.mockImplementationOnce(
      () =>
        new Promise<Response>((done) => {
          finish = done;
        })
    );
    const confirming = fixture.componentInstance['confirmMedia']();
    await render();
    expect(fixture.componentInstance.canLeave()).toBe(false);
    fixture.componentInstance['closeMediaEditor']();
    expect(fixture.componentInstance['mediaEditor']()).not.toBeNull();
    expect(fixture.componentInstance['draft']()?.media).toBeUndefined();
    accessEpoch.set(1);
    await render();
    finish(
      response(
        {
          id: next,
          viewId: id,
          contentType: 'image/png',
          size: 3,
          createdAt: '2026-10-26T10:00:00Z',
        },
        201
      )
    );
    await confirming;
    expect(fixture.componentInstance['draft']()?.media).toBeUndefined();
    expect(fixture.componentInstance['uploading']()).toBe(false);
  });

  it('authorizes draft PDFs against the editor session and current central snapshot', async () => {
    await click('Bearbeiten');
    send.mockResolvedValueOnce(response(snapshot));
    await expect(fixture.componentInstance['authorizeDraftExport']()).resolves.toBeUndefined();
    expect(TestBed.inject(Auth).requireEditorSession).toHaveBeenCalledTimes(1);
    expect(send.mock.calls.at(-1)[1].method).toBe('GET');
    send.mockResolvedValueOnce(response({ ...snapshot, revision: next }));
    await expect(fixture.componentInstance['authorizeDraftExport']()).rejects.toThrow('zentral');
    send.mockResolvedValueOnce(response({}, 403));
    await expect(fixture.componentInstance['authorizeDraftExport']()).rejects.toThrow();
  });
  it('keeps list refresh and final visibility while removing redundant tools and category management', async () => {
    expect(button('Zentrale Liste aktualisieren')).toBeDefined();
    for (const label of [
      'Weitere Werkzeuge',
      'Browserentwürfe prüfen',
      'Browserstand sichern',
      'Bearbeiteten Stand sichern',
      'Serverstand laden',
      'Alterskohorten & Lebenslagen',
    ])
      expect(host.textContent).not.toContain(label);
    await click('Bearbeiten');
    expect(host.querySelector('[name="sichtbarkeit"]')).toBeNull();
    fixture.componentInstance['guidedStep'].set(4);
    await render();
    expect(
      host
        .querySelector('[name="sichtbarkeit"]')
        ?.closest('[aria-label="Geprüfte Ansicht bereitstellen"]')
    ).not.toBeNull();
    expect(host.querySelector('.editing-header [name="sichtbarkeit"]')).toBeNull();
    const radios = [...host.querySelectorAll<HTMLInputElement>('input[name="sichtbarkeit"]')];
    expect(radios).toHaveLength(2);
    expect(radios.every((radio) => radio.type === 'radio')).toBe(true);
    expect(radios[0].checked).toBe(!fixture.componentInstance['draft']()!.isPublic);
    radios[1].checked = true;
    radios[1].dispatchEvent(new Event('change', { bubbles: true }));
    await render();
    expect(fixture.componentInstance['draft']()!.isPublic).toBe(true);
    const visibility = host.querySelector('app-visibility-choice')!;
    const results = host.querySelector('[data-review-results]')!;
    const actions = host.querySelector('.step-actions')!;
    expect(
      visibility.compareDocumentPosition(results) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      results.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(host.querySelectorAll('[data-review-results]')).toHaveLength(1);
    fixture.componentInstance['saving'].set(true);
    await render();
    expect(visibility.querySelector('fieldset')!.disabled).toBe(true);
  });
  it('saves incomplete new content as a central draft before leaving, without publishing', async () => {
    await click('Neue Themenansicht');
    const original = fixture.componentInstance['draft']()!;
    const before = send.mock.calls.length;
    const leave = fixture.componentInstance.canLeave();
    await render();
    expect(fixture.componentInstance.canLeave()).toBe(false);
    send.mockResolvedValueOnce(
      response(
        { ...snapshot, content: { ...original, id, published: false, isPublic: false } },
        201
      )
    );
    await click('Speichern');
    await expect(leave).resolves.toBe(true);
    const writes = send.mock.calls.slice(before).filter((call) => call[1].method !== 'GET');
    expect(writes).toHaveLength(1);
    expect(writes[0][1].method).toBe('POST');
    const payload = JSON.parse(writes[0][1].body);
    expect(payload.content.question).toBe('');
    expect(payload.content.topicField).toBe('');
    expect(payload.content.leadIndicator).toBe('');
    expect(payload.content.published).toBe(false);
    expect(payload.ownerOrganization).toBe(organizations()[0]);
  });

  it('keeps incomplete input after a rejected leave save and allows a deliberate retry', async () => {
    await click('Neue Themenansicht');
    await enter('Unvollständige Frage');
    const leave = fixture.componentInstance.canLeave();
    await render();
    send.mockResolvedValueOnce(response({ error: { code: 'INVALID_INPUT' } }, 400));
    await click('Speichern');
    await expect(leave).resolves.toBe(false);
    expect(value()).toBe('Unvollständige Frage');
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(fixture.componentInstance['changed']()).toBe(true);
  });

  it('discards only after explicit choice and closes via icon, Escape or backdrop without a write', async () => {
    await click('Neue Themenansicht');
    await enter('Behalten');
    const before = send.mock.calls.length;
    for (const method of ['icon', 'escape', 'backdrop']) {
      const leave = fixture.componentInstance.canLeave();
      await render();
      const dialog = host.querySelector<HTMLDialogElement>(
        'dialog[aria-labelledby="leave-title"]'
      )!;
      expect(dialog).not.toBeNull();
      expect(
        Array.from(dialog.querySelectorAll('button')).map((b) => b.textContent?.trim())
      ).not.toContain('Abbrechen');
      if (method === 'icon')
        dialog.querySelector<HTMLButtonElement>('[aria-label="Dialog schließen"]')!.click();
      if (method === 'escape') dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
      if (method === 'backdrop')
        dialog.dispatchEvent(new MouseEvent('click', { clientX: -1, clientY: -1, bubbles: true }));
      await expect(leave).resolves.toBe(false);
      await render();
      expect(value()).toBe('Behalten');
    }
    const leave = fixture.componentInstance.canLeave();
    await render();
    await click('Verwerfen');
    await expect(leave).resolves.toBe(true);
    expect(send).toHaveBeenCalledTimes(before);
    expect(fixture.componentInstance['changed']()).toBe(false);
  });

  it('blocks leaving and native unload during pending saves or uploads', async () => {
    await click('Bearbeiten');
    for (const state of ['saving', 'uploading'] as const) {
      fixture.componentInstance[state].set(true);
      expect(fixture.componentInstance.canLeave()).toBe(false);
      const event = new Event('beforeunload', { cancelable: true });
      fixture.componentInstance['protectUnsaved'](event as BeforeUnloadEvent);
      expect(event.defaultPrevented).toBe(true);
      fixture.componentInstance[state].set(false);
    }
  });
});
