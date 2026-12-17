import { Component, input, signal } from '@angular/core';
import { Auth } from 'app/services/auth/auth.service';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DATA_MANAGEMENT, VIEW_STORE, EDITORIAL_VIEW_STORE } from 'app/app.providers';
import { LocalViewStore } from 'app/services/view-store/view-store.service';
import { VIEWS } from 'app/components/topic-view/topic-views.data';
import { TopicView } from 'app/components/topic-view/topic-view.component';
import { ViewPage } from './view-page.component';

@Component({
  selector: 'app-topic-view',
  template: '<ng-content select="[topicNavigation]" /><ng-content select="[topicEditAction]" />',
})
class ViewStub {
  readonly view = input<unknown>();
  readonly data = input<unknown>();
  readonly authorizeExport = input<unknown>();
}

describe('Öffentliche Ansichtenroute mit lokalem Modellvertrag', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  async function render() {
    TestBed.configureTestingModule({
      imports: [ViewPage],
      providers: [
        provideRouter([]),
        { provide: VIEW_STORE, useValue: new LocalViewStore([]) },
        { provide: DATA_MANAGEMENT, useValue: {} },
      ],
    }).overrideComponent(ViewPage, {
      remove: { imports: [TopicView] },
      add: { imports: [ViewStub] },
    });
    const fixture = TestBed.createComponent(ViewPage);
    fixture.componentRef.setInput('id', 'eigene-ansicht');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('zeigt einen gespeicherten Entwurf auch beim direkten öffentlichen Aufruf nicht an', async () => {
    await new LocalViewStore([]).save({ ...VIEWS[0], id: 'eigene-ansicht', published: false });
    const host = await render();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('nicht verfügbar');
    expect(host.querySelector('app-topic-view')).toBeNull();
  });

  it('meldet eine zukünftige Schemafassung statt dauerhaftem Ladezustand und erhält den Rohbestand', async () => {
    const key = 'kommonitor-kompakt-ansichten-v1';
    const raw = JSON.stringify({ schemaVersion: 9, views: [], deleted: [] });
    localStorage.setItem(key, raw);
    const host = await render();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Schemafassung');
    expect(host.textContent).not.toContain('wird geladen');
    expect(localStorage.getItem(key)).toBe(raw);
  });
});

describe('Zentrale Einzelansicht und Sitzungsgrenze', () => {
  const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  it('bündelt Hintergrundereignisse und erhält unveränderte Darstellung ohne Remount', async () => {
    const view = { ...VIEWS[0], id, published: true };
    const get = jest.fn().mockResolvedValue(view);
    TestBed.configureTestingModule({
      imports: [ViewPage],
      providers: [
        provideRouter([]),
        { provide: Auth, useValue: { accessEpoch: signal(0) } },
        { provide: VIEW_STORE, useValue: { get } },
        { provide: DATA_MANAGEMENT, useValue: {} },
      ],
    }).overrideComponent(ViewPage, {
      set: { template: '@if (view(); as a) { <div class="content">{{ a.question }}</div> }' },
    });
    const fixture = TestBed.createComponent(ViewPage);
    fixture.componentRef.setInput('id', id);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const content = fixture.nativeElement.querySelector('.content');
    const component = fixture.componentInstance as unknown as { view(): typeof view };
    const original = component.view();
    let finish!: (value: typeof view | null) => void;
    get.mockImplementationOnce(
      () =>
        new Promise((done) => {
          finish = done;
        })
    );
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    fixture.detectChanges();
    expect(get).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.querySelector('.content')).toBe(content);
    finish({ ...view });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.view()).toBe(original);
    expect(fixture.nativeElement.querySelector('.content')).toBe(content);
    get.mockResolvedValueOnce({ ...view, question: 'Geändert' });
    window.dispatchEvent(new Event('focus'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(content.textContent).toBe('Geändert');
    get.mockResolvedValueOnce(null);
    window.dispatchEvent(new Event('focus'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.content')).toBeNull();
  });
  it('liest direkt, verwirft alte Sitzungsantworten und sperrt Exporte nach Entzug', async () => {
    const epoch = signal(0);
    const view = { ...VIEWS[0], id, published: true };
    let finish!: (value: typeof view) => void;
    const get = jest
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            finish = done;
          })
      )
      .mockResolvedValue(view);
    const all = jest.fn();
    TestBed.configureTestingModule({
      imports: [ViewPage],
      providers: [
        provideRouter([]),
        { provide: Auth, useValue: { accessEpoch: epoch } },
        { provide: VIEW_STORE, useValue: { get, all } },
        { provide: DATA_MANAGEMENT, useValue: {} },
      ],
    }).overrideComponent(ViewPage, {
      remove: { imports: [TopicView] },
      add: { imports: [ViewStub] },
    });
    const fixture = TestBed.createComponent(ViewPage);
    fixture.componentRef.setInput('id', id);
    fixture.detectChanges();
    epoch.set(1);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    finish({ ...view, question: 'Veraltete Sitzung' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Veraltete Sitzung');
    expect(all).not.toHaveBeenCalled();
    get.mockResolvedValueOnce(null);
    const component = fixture.componentInstance as unknown as { authorizeExport(): Promise<void> };
    await expect(component.authorizeExport()).rejects.toThrow('nicht mehr unverändert verfügbar');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('nicht verfügbar');
  });
});

describe('Direkter Bearbeitungseinstieg', () => {
  it.each([true, false])(
    'zeigt den Link nur nach erfolgreicher Objektprüfung (%s)',
    async (allowed) => {
      const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
      const epoch = signal(0);
      const canEdit = signal(true);
      const get = allowed
        ? jest.fn().mockResolvedValue({})
        : jest.fn().mockRejectedValue(Error('404'));
      TestBed.configureTestingModule({
        imports: [ViewPage],
        providers: [
          provideRouter([]),
          { provide: Auth, useValue: { accessEpoch: epoch, canEdit } },
          {
            provide: VIEW_STORE,
            useValue: { get: async () => ({ ...VIEWS[0], id, published: true }) },
          },
          { provide: EDITORIAL_VIEW_STORE, useValue: { get } },
          { provide: DATA_MANAGEMENT, useValue: {} },
        ],
      }).overrideComponent(ViewPage, {
        remove: { imports: [TopicView] },
        add: { imports: [ViewStub] },
      });
      const fixture = TestBed.createComponent(ViewPage);
      fixture.componentRef.setInput('id', id);
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();
      const link = fixture.nativeElement.querySelector(
        '.edit-action a'
      ) as HTMLAnchorElement | null;
      expect(get).toHaveBeenCalledWith(id);
      expect((fixture.componentInstance as unknown as { editable(): boolean }).editable()).toBe(
        allowed
      );
      expect(!!link).toBe(allowed);
      expect(fixture.nativeElement.querySelectorAll('.back a')).toHaveLength(1);
      expect(
        fixture.nativeElement.querySelector('app-topic-view [topicNavigation] .back a')
      ).not.toBeNull();
      if (allowed) expect(link?.getAttribute('href')).toBe('/redaktion?bearbeiten=' + id);
      canEdit.set(false);
      epoch.set(1);
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.edit-action')).toBeNull();
    }
  );
});
