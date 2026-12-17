import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Auth } from 'app/services/auth/auth.service';
import { EnvConfig } from 'app/services/env-config/env-config.service';
import { installationDesign } from 'app/services/env-config/installation-design';
import { InstallationDefaults } from 'app/services/installation-defaults/installation-defaults.service';
import { DesignContext } from 'app/services/organization-design/design-context.service';
import type { DesignSnapshot } from 'app/services/organization-design/organization-design';
import { OrganizationDesignService } from 'app/services/organization-design/organization-design.service';
import { TopicView } from './topic-view.component';
import { VIEWS } from './topic-views.data';

describe('Organisationsdesign in Themenansicht und Vorschau', () => {
  const base = installationDesign(undefined);
  const branded = {
    name: 'Stadtgestaltung',
    subtitle: '',
    logo: '',
    font: 'serif' as const,
    tokens: { ...base.tokens, accent: '#c47622' },
  };
  const accessEpoch = signal(1);
  let api: { forView: jest.Mock; get: jest.Mock };
  beforeEach(() => {
    accessEpoch.set(1);
    api = { forView: jest.fn(async () => ({ revision: 'v1', design: branded })), get: jest.fn() };
    TestBed.configureTestingModule({
      imports: [TopicView],
      providers: [
        { provide: Auth, useValue: { accessEpoch, readerToken: async () => null } },
        {
          provide: EnvConfig,
          useValue: { design: base, topicViewsApiUrl: 'https://example.org/api/topic-views' },
        },
        { provide: InstallationDefaults, useValue: { spatialLevel: async () => null } },
        { provide: OrganizationDesignService, useValue: api },
      ],
    }).overrideComponent(TopicView, { set: { template: '', imports: [] } });
  });
  const setup = () => {
    const fixture = TestBed.createComponent(TopicView);
    fixture.componentRef.setInput('view', {
      ...VIEWS[0],
      id: 'first',
      leadIndicator: '',
      leadIndicatorId: undefined,
    });
    fixture.componentRef.setInput('data', { topics: async () => [] });
    fixture.detectChanges();
    return fixture;
  };
  it('wendet Markenwerte am Themenhost an und hält den Installationsrahmen unverändert', async () => {
    const shellBefore = document.documentElement.style.cssText;
    const fixture = setup();
    await fixture.whenStable();
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.style.getPropertyValue('--accent')).toBe('#c47622');
    expect(host.style.getPropertyValue('--custom-font-family')).toContain('Georgia');
    expect(TestBed.inject(DesignContext).forElement(host).name).toBe('Stadtgestaltung');
    expect(document.documentElement.style.cssText).toBe(shellBefore);
    fixture.destroy();
    expect(TestBed.inject(DesignContext).forElement(host)).toBe(base);
  });
  it('lädt das Design bei Textänderungen derselben Ansicht nicht neu', async () => {
    const fixture = setup();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.forView).toHaveBeenCalledTimes(1);
    fixture.componentRef.setInput('view', {
      ...VIEWS[0],
      id: 'first',
      leadIndicator: '',
      leadIndicatorId: undefined,
      ownerMail: 'n',
    });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(api.forView).toHaveBeenCalledTimes(1);
  });
  it('verwirft eine späte alte Antwort nach Ansichtswechsel und setzt bei Fehler auf Standard zurück', async () => {
    let resolve!: (snapshot: DesignSnapshot) => void;
    api.forView.mockImplementationOnce(
      () => new Promise<DesignSnapshot>((done) => (resolve = done))
    );
    const fixture = setup();
    fixture.componentRef.setInput('view', {
      ...VIEWS[0],
      id: 'next',
      leadIndicator: '',
      leadIndicatorId: undefined,
    });
    api.forView.mockRejectedValueOnce(new Error('Serverfunktion fehlt'));
    fixture.detectChanges();
    resolve({ revision: 'old', design: branded });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(TestBed.inject(DesignContext).forElement(fixture.nativeElement)).toBe(base);
    expect(fixture.nativeElement.style.getPropertyValue('--accent')).toBe(base.tokens.accent);
  });
  it('verhindert Export während Designladen und nach einer konkurrierenden Designänderung', async () => {
    let resolve!: (snapshot: DesignSnapshot) => void;
    api.forView.mockImplementationOnce(
      () => new Promise<DesignSnapshot>((done) => (resolve = done))
    );
    const fixture = setup();
    await expect(fixture.componentInstance.authorizeDirectExport()).rejects.toThrow('noch geladen');
    resolve({ revision: 'v1', design: branded });
    await new Promise((done) => setTimeout(done, 0));
    await fixture.whenStable();
    fixture.detectChanges();
    api.forView.mockResolvedValue({ revision: 'v2', design: branded });
    await expect(fixture.componentInstance.authorizeDirectExport()).rejects.toThrow('geändert');
  });
  it('nutzt für eine ausdrücklich gewählte neue Vorschauorganisation das gezielte Design', async () => {
    api.get.mockResolvedValue({ revision: 'v1', design: branded });
    const fixture = TestBed.createComponent(TopicView);
    fixture.componentRef.setInput('view', {
      ...VIEWS[0],
      leadIndicator: '',
      leadIndicatorId: undefined,
    });
    fixture.componentRef.setInput('data', { topics: async () => [] });
    fixture.componentRef.setInput('preview', true);
    fixture.componentRef.setInput('designOrganization', 'Gezielte Organisation');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(api.get).toHaveBeenCalledWith('Gezielte Organisation');
    expect(api.forView).not.toHaveBeenCalled();
  });
});
