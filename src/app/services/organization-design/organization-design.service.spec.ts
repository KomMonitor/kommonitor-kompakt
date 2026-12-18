import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Auth } from '../auth/auth.service';
import { EnvConfig } from '../env-config/env-config.service';
import { installationDesign } from '../env-config/installation-design';
import { OrganizationDesignService } from './organization-design.service';

describe('Organization design service', () => {
  const accessEpoch = signal(1);
  const readerToken = jest.fn(async () => 'synthetic-token');
  let send: jest.Mock;
  const snapshot = { revision: 'r1', design: null };
  const response = (body: unknown, status = 200) => ({
    ok: status < 400,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  });
  const service = () => TestBed.inject(OrganizationDesignService);
  beforeEach(() => {
    accessEpoch.set(1);
    readerToken.mockClear();
    send = jest.fn(async () => response(snapshot));
    globalThis.fetch = send;
    TestBed.configureTestingModule({
      providers: [
        { provide: Auth, useValue: { readerToken, accessEpoch, canEdit: () => true } },
        {
          provide: EnvConfig,
          useValue: { topicViewsApiUrl: 'https://example.org/api/topic-views' },
        },
      ],
    });
  });
  it('requests publicly resolved context without a token or owner data', async () => {
    readerToken.mockResolvedValueOnce(null as unknown as string);
    expect(await service().forView('view', false)).toEqual(snapshot);
    expect(readerToken).toHaveBeenCalledTimes(1);
    expect(String(send.mock.calls[0][0])).toBe(
      'https://example.org/api/topic-views/published/view/design'
    );
    expect(send.mock.calls[0][1]).toMatchObject({
      headers: {},
      cache: 'no-store',
      credentials: 'omit',
    });
  });
  it('sends the existing reader session to the published design path for protected publications', async () => {
    await service().forView('private-view', false);
    expect(send.mock.calls[0][1].headers.Authorization).toBe('Bearer synthetic-token');
  });
  it('uses the protected design endpoint for drafts', async () => {
    await service().forView('view', true);
    expect(String(send.mock.calls[0][0])).toBe('https://example.org/api/topic-views/view/design');
    expect(send.mock.calls[0][1].headers.Authorization).toBe('Bearer synthetic-token');
  });
  it('derives administrative permissions exclusively from the server list', async () => {
    send.mockResolvedValue(response({ organizations: [], globalAdmin: false }));
    expect(await service().organizations()).toEqual({ organizations: [], globalAdmin: false });
  });
  it('fully encodes an explicitly selected organization', async () => {
    await service().get('Kreis.mit.Punkt / Süd');
    expect(String(send.mock.calls[0][0])).toBe(
      'https://example.org/api/organization-designs/Kreis.mit.Punkt%20%2F%20S%C3%BCd'
    );
  });
  it('sends the expected revision and preserves the reset tombstone', async () => {
    send.mockResolvedValue(response({ revision: 'r2', design: null }));
    expect(await service().reset('Stadt', 'r1')).toEqual({ revision: 'r2', design: null });
    expect(JSON.parse(send.mock.calls[0][1].body)).toEqual({ expectedRevision: 'r1' });
  });
  it('clearly reports an old API and conflicts without attempting an overwrite', async () => {
    send.mockResolvedValueOnce(response({}, 404)).mockResolvedValueOnce(response({}, 409));
    await expect(service().get('Stadt')).rejects.toThrow('Serverfunktion');
    await expect(service().reset('Stadt', 'old')).rejects.toMatchObject({ status: 409 });
    expect(send).toHaveBeenCalledTimes(2);
  });
  it('treats an invalid successful write response as an unconfirmed change', async () => {
    send.mockResolvedValue(response({}));
    const base = installationDesign(undefined);
    await expect(
      service().save('Stadt', null, {
        name: 'Stadt',
        subtitle: '',
        logo: '',
        font: 'system',
        tokens: base.tokens,
      })
    ).rejects.toMatchObject({ uncertain: true });
  });
  it('discards late responses after a permission change', async () => {
    send.mockImplementation(async () => {
      accessEpoch.set(2);
      return response(snapshot);
    });
    await expect(service().get('Stadt')).rejects.toMatchObject({ status: 401 });
  });
});
