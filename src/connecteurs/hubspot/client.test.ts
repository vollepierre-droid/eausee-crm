import { describe, expect, it, vi } from 'vitest';
import { fauxHubspot } from '../../../test/faux-hubspot.js';
import { createHubspotClient, HubspotError } from './client.js';

const fiches = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: String(i + 1), properties: {} }));
const sleep = vi.fn(async (_ms: number) => {});
const monter = (faux = fauxHubspot()) => ({
  faux,
  client: createHubspotClient('change-me', { fetch: faux.fetch, sleep }),
});

describe('client HubSpot', () => {
  it('envoie le jeton en Bearer', async () => {
    const { faux, client } = monter();
    await client.list('contacts', ['email']);
    expect(faux.requetes[0]!.entetes.authorization).toBe('Bearer change-me');
    expect(
      faux.requetes[0]!.url.startsWith('https://api.hubapi.com/crm/v3/objects/contacts?'),
    ).toBe(true);
  });

  it('suit la pagination et demande propriétés et liaisons', async () => {
    const { faux, client } = monter(fauxHubspot({ objets: { contacts: fiches(250) } }));
    const lus = await client.list('contacts', ['email', 'phone'], ['companies']);
    expect(lus).toHaveLength(250);
    expect(faux.appels).toHaveLength(3);
    expect(faux.appels[0]!.path).toContain('limit=100');
    expect(faux.appels[0]!.path).toContain('properties=email%2Cphone');
    expect(faux.appels[0]!.path).toContain('associations=companies');
  });

  it('reprend après un 429 en respectant Retry-After', async () => {
    sleep.mockClear();
    const { faux, client } = monter();
    faux.echouer('/crm', 429, 1, { 'retry-after': '1' });
    await client.list('contacts', []);
    expect(sleep).toHaveBeenCalledWith(1000);
    expect(faux.appels).toHaveLength(2);
  });

  it('reprend un 500 avec une attente croissante puis abandonne', async () => {
    sleep.mockClear();
    const { faux, client } = monter();
    faux.echouer('/crm', 500);
    await expect(client.list('contacts', [])).rejects.toMatchObject({ status: 500 });
    expect(faux.appels).toHaveLength(5);
    const attentes = sleep.mock.calls.map((c) => c[0]);
    expect(attentes).toHaveLength(4);
    expect([...attentes].sort((a, b) => a - b)).toEqual(attentes);
    expect(new Set(attentes).size).toBe(4);
  });

  it('ne reprend pas un 401 et ne révèle pas le jeton', async () => {
    const { faux, client } = monter();
    faux.echouer('/crm', 401);
    const erreur = await client.request('GET', '/crm/v3/objects/contacts').catch((e: unknown) => e);
    expect(erreur).toBeInstanceOf(HubspotError);
    expect((erreur as HubspotError).status).toBe(401);
    expect((erreur as Error).message).not.toContain('change-me');
    expect(faux.appels).toHaveLength(1);
  });

  it('ne reprend pas une écriture POST après une erreur serveur', async () => {
    const { faux, client } = monter();
    faux.echouer('/crm', 500);
    await expect(client.request('POST', '/crm/v3/objects/notes', {})).rejects.toThrow();
    expect(faux.appels).toHaveLength(1);
  });

  it('signale une panne réseau avec le statut 0', async () => {
    const client = createHubspotClient('change-me', {
      fetch: async () => {
        throw new Error('hors ligne');
      },
      sleep,
    });
    await expect(client.request('GET', '/crm/v3/objects/contacts')).rejects.toMatchObject({
      status: 0,
      message: expect.stringMatching(/^HubSpot injoignable/),
    });
  });
});
