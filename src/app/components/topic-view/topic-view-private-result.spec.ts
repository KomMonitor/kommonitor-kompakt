import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Auth } from 'app/services/auth/auth.service';
import { DataManagement } from 'app/services/data-management/data-management.service';
import { InstallationDefaults } from 'app/services/installation-defaults/installation-defaults.service';
import { EnvConfig } from 'app/services/env-config/env-config.service';
import { TopicView } from './topic-view.component';
import { VIEWS } from './testing/topic-views.data';

/** Synthetic HTTP boundary. The target stays 100 and the reader token stays unchanged. */
describe('Private stored results across display and export boundaries', () => {
  const originalFetch = globalThis.fetch;
  let allowed: boolean;
  let sourceValue: number;
  let extraRights: boolean;
  let reader: string;
  let epoch: ReturnType<typeof signal<number>>;
  let calls: { path: string; cache?: RequestCache }[];
  const metadata = (id: string) => ({
    indicatorId: id,
    datasetName: id,
    unit: 'synthetic',
    applicableDates: ['2025-01-01'],
    applicableSpatialUnits: [{ spatialUnitName: 'Synthetic level', privateResultGeneration: 1 }],
    regionalReferenceValues:
      allowed || reader === 'C' || id === 'legacy' ? [{ year: 2025, mean: 100, sum: 100 }] : [],
  });
  beforeEach(() => {
    allowed = true;
    sourceValue = 90;
    extraRights = false;
    reader = 'A';
    epoch = signal(7);
    calls = [];
    globalThis.fetch = jest.fn(async (url, options) => {
      const path = String(url).split('/management')[1]!;
      calls.push({ path, cache: options?.cache });
      let raw: unknown = [];
      if (path === '/indicators')
        raw = [metadata('target'), metadata('companion'), metadata('legacy')];
      else if (path === '/spatial-units')
        raw = [{ spatialUnitId: 'K', spatialUnitLevel: 'Synthetic level' }];
      else if (/^\/indicators\/(target|companion|legacy)$/.test(path))
        raw = metadata(path.split('/')[2]!);
      else if (path.includes('/K/2025/')) {
        if (!allowed && reader !== 'C' && !path.includes('/legacy/'))
          return {
            ok: false,
            status: 404,
            statusText: 'Not found',
            text: async () => '',
          } as Response;
        raw = {
          features: [{ properties: { ID: 'T', NAME: 'Synthetic target', 'DATE_2025-01-01': 100 } }],
        };
      }
      // Historical source values and extra rights are server state, never a client hash oracle.
      void sourceValue;
      void extraRights;
      return { ok: true, text: async () => JSON.stringify(raw) } as Response;
    });
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  async function setup(leadId = 'target') {
    const data = new DataManagement({
      baseUrl: 'https://synthetic.invalid',
      token: () => `synthetic-reader-${reader}`,
      accessEpoch: () => epoch(),
    });
    TestBed.configureTestingModule({
      imports: [TopicView],
      providers: [
        {
          provide: Auth,
          useValue: { accessEpoch: epoch, readerToken: async () => `synthetic-reader-${reader}` },
        },
        { provide: InstallationDefaults, useValue: { spatialLevel: async () => null } },
        { provide: EnvConfig, useValue: { dataSource: 'SYNTHETIC_DATA' } },
      ],
    }).overrideComponent(TopicView, {
      set: {
        template: '<p data-value>{{ lead()?.rows?.[0]?.values?.[0]?.value }}</p>',
        imports: [],
      },
    });
    const fixture = TestBed.createComponent(TopicView);
    fixture.componentRef.setInput('view', {
      ...VIEWS[0],
      leadIndicator: leadId,
      leadIndicatorId: leadId,
      companionIndicators: leadId === 'legacy' ? [] : ['companion'],
      companionIndicatorIds: leadId === 'legacy' ? [] : ['companion'],
      spatialLevel: 'Synthetic level',
      year: 2025,
      georesources: [],
    });
    fixture.componentRef.setInput('data', data);
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    const view = fixture.componentInstance;
    const internal = view as unknown as {
      lead: () => unknown;
      companions: () => unknown[];
      fieldIndicators: () => unknown[];
      chooseIndicator(id: string | null): Promise<void>;
      shown: () => unknown;
      withGeometry: () => Map<string, unknown>;
      selectArea(id: string | null): Promise<void>;
    };
    return { data, fixture, view, internal };
  }
  const settle = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
    await new Promise<void>((r) => setTimeout(r, 0));
  };

  it('discards displayed values, references and geometry after denied export with the same token', async () => {
    const { fixture, view, internal, data } = await setup();
    expect(fixture.nativeElement.textContent).toContain('100');
    await data.indicators(); // Filled catalog cache as well as filled view state.
    allowed = false;
    await expect(view.authorizeDirectExport()).rejects.toThrow();
    fixture.detectChanges();
    expect(internal.lead()).toBeNull();
    expect(internal.companions()).toEqual([]);
    expect(internal.withGeometry().size).toBe(0);
    expect(JSON.stringify(internal.fieldIndicators())).not.toContain('100');
    expect(fixture.nativeElement.textContent).not.toContain('100');
    expect(
      (await data.indicators()).find((i) => i.id === 'target')?.regionalReferenceValues
    ).toEqual([]);
    expect(epoch()).toBe(7);
  });

  it('checks the server before displaying an already cached indicator again', async () => {
    const { internal } = await setup();
    await internal.chooseIndicator('companion');
    expect(internal.withGeometry().size).toBe(1);
    allowed = false;
    await internal.chooseIndicator(null);
    expect(internal.shown()).toBeNull();
    expect(internal.lead()).toBeNull();
  });

  it('reaches the server for new display instead of using a browser value response', async () => {
    await setup();
    expect(calls.filter((call) => call.path.includes('/K/2025/')).length).toBeGreaterThan(0);
    expect(
      calls
        .filter((call) => call.path.includes('/K/2025/'))
        .every((call) => call.cache === 'no-store')
    ).toBe(true);
  });

  it('checks the server before displaying a cached area time series', async () => {
    const { internal } = await setup();
    allowed = false;
    await internal.selectArea('T');
    expect(internal.lead()).toBeNull();
  });

  it('keeps the independently authorized control reader at 100', async () => {
    reader = 'C';
    const { view, internal } = await setup();
    allowed = false;
    await expect(view.authorizeDirectExport()).resolves.toBeUndefined();
    expect(JSON.stringify(internal.lead())).toContain('100');
  });

  it('keeps an unmarked target from an older saved view at 100', async () => {
    const { view, internal } = await setup('legacy');
    allowed = false;
    await expect(view.authorizeDirectExport()).resolves.toBeUndefined();
    expect(JSON.stringify(internal.lead())).toContain('100');
  });

  it('discards a late geometry response after server denial', async () => {
    const { data, view, internal } = await setup();
    const original = data.dataset.bind(data);
    let finish!: () => void;
    jest.spyOn(data, 'dataset').mockImplementation(async (...args) => {
      const value = await original(...args);
      if (args[0] === 'companion' && args[3])
        await new Promise<void>((resolve) => {
          finish = resolve;
        });
      return value;
    });
    const pending = internal.chooseIndicator('companion');
    await settle();
    expect(finish).toBeDefined();
    allowed = false;
    await expect(view.authorizeDirectExport()).rejects.toThrow();
    finish();
    await pending;
    expect(internal.lead()).toBeNull();
    expect(internal.withGeometry().size).toBe(0);
  });

  it('separates an account change and rejects an old in-flight dataset', async () => {
    const { data, fixture, internal } = await setup();
    const original = globalThis.fetch;
    let finish!: (response: Response) => void;
    globalThis.fetch = jest.fn(async (url, options) => {
      const response = await original(url, options);
      if (String(url).includes('/target/K/'))
        return new Promise<Response>((resolve) => {
          finish = resolve;
        }).then(() => response);
      return response;
    });
    const pending = data.dataset('target', 'K', 2025);
    const rejected = expect(pending).rejects.toMatchObject({ status: 401 });
    await settle();
    reader = 'anonymous';
    allowed = false;
    epoch.set(8);
    fixture.detectChanges();
    finish({} as Response);
    await rejected;
    await settle();
    expect(internal.lead()).toBeNull();
  });

  it('keeps unchanged authorized 100 exportable after extra rights and historical source changes', async () => {
    const { view, internal } = await setup();
    extraRights = true;
    sourceValue = 95;
    await expect(view.authorizeDirectExport()).resolves.toBeUndefined();
    expect(JSON.stringify(internal.lead())).toContain('100');
  });
});
