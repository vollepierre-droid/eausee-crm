import { afterEach, describe, expect, it } from 'vitest';
import { fauxGoogle } from '../../../test/faux-google.js';
import { createTestDb } from '../../../test/postgres.js';
import { buildApp } from '../../app.js';
import { loadConfig } from '../../config.js';
import { jetons } from '../../db/schema.js';
import { createGoogleClient, GoogleError } from './client.js';
import { chiffrer, dechiffrer, ecrireJeton, lireJeton } from './jetons.js';
import { adresseAutorisation, PORTEES } from './oauth.js';

const aFermer: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const f of aFermer.splice(0)) await f();
});
const CLE = 'cle-de-test-change-me';

describe('autorisation', () => {
  it('demande exactement les quatre droits, avec PKCE', () => {
    const u = new URL(
      adresseAutorisation({
        clientId: 'id',
        retour: 'http://localhost:4600/api/google/retour',
        etat: 'e',
        defi: 'd',
      }),
    );
    expect(u.searchParams.get('scope')!.split(' ')).toEqual([
      'https://www.googleapis.com/auth/calendar.readonly',
      'https://www.googleapis.com/auth/calendar.app.created',
      'https://www.googleapis.com/auth/gmail.readonly',
      'https://www.googleapis.com/auth/gmail.compose',
    ]);
    expect(PORTEES).toHaveLength(4);
    expect(Object.fromEntries(u.searchParams)).toMatchObject({
      access_type: 'offline',
      prompt: 'consent',
      code_challenge: 'd',
      code_challenge_method: 'S256',
      state: 'e',
      response_type: 'code',
    });
  });

  it('chiffre de façon réversible et refuse une mauvaise clé', () => {
    const a = chiffrer('secret', CLE);
    expect(a).not.toContain('secret');
    expect(chiffrer('secret', CLE)).not.toBe(a);
    expect(dechiffrer(a, CLE)).toBe('secret');
    expect(() => dechiffrer(a, 'autre')).toThrow();
  });
});

async function monter(opts: { cle?: string | null } = {}) {
  const base = await createTestDb();
  const faux = fauxGoogle();
  let horloge = new Date('2026-12-01T08:00:00Z');
  const config = loadConfig({
    DATABASE_URL: 'x',
    GOOGLE_CLIENT_ID: 'id',
    GOOGLE_CLIENT_SECRET: 'change-me',
    CLE_CHIFFREMENT: opts.cle === null ? '' : CLE,
  });
  const app = buildApp({ config, db: base.db, now: () => horloge, fetchGoogle: faux.fetch });
  aFermer.push(
    () => app.close(),
    () => base.close(),
  );
  const get = (url: string) => app.inject({ url, headers: { host: 'localhost:4600' } });
  return {
    ...base,
    faux,
    app,
    get,
    avancer: (ms: number) => (horloge = new Date(horloge.getTime() + ms)),
  };
}
const etatDe = (r: { headers: Record<string, unknown> }) =>
  new URL(String(r.headers.location)).searchParams.get('state')!;

describe('routes de connexion', () => {
  it('redirige vers Google puis enregistre le jeton chiffré', async () => {
    const m = await monter();
    const depart = await m.get('/api/google/connexion');
    expect(depart.statusCode).toBe(302);
    const retour = await m.get(`/api/google/retour?code=abc&state=${etatDe(depart)}`);
    expect(retour.statusCode).toBe(302);
    expect(retour.headers.location).toBe('/#/secretaire');
    expect(m.faux.appels[0]!.body).toMatchObject({
      grant_type: 'authorization_code',
      code: 'abc',
      redirect_uri: 'http://localhost:4600/api/google/retour',
    });
    expect(
      (m.faux.appels[0]!.body as { code_verifier: string }).code_verifier.length,
    ).toBeGreaterThan(40);
    const [j] = await m.db.select().from(jetons);
    expect(j!.secret).not.toContain('rafraichir');
    expect(await lireJeton(m.db, CLE)).toBe('rafraichir-change-me');
  });

  it('refuse un état inconnu, rejoué ou expiré, sans appeler Google', async () => {
    const m = await monter();
    expect((await m.get('/api/google/retour?code=abc&state=zzz')).statusCode).toBe(400);
    const etat = etatDe(await m.get('/api/google/connexion'));
    await m.get(`/api/google/retour?code=abc&state=${etat}`);
    expect((await m.get(`/api/google/retour?code=abc&state=${etat}`)).statusCode).toBe(400);
    const vieux = etatDe(await m.get('/api/google/connexion'));
    m.avancer(11 * 60_000);
    expect((await m.get(`/api/google/retour?code=abc&state=${vieux}`)).statusCode).toBe(400);
    expect(m.faux.appels).toHaveLength(1);
  });

  it('signale un refus de l’utilisateur', async () => {
    const m = await monter();
    const etat = etatDe(await m.get('/api/google/connexion'));
    const r = await m.get(`/api/google/retour?error=access_denied&state=${etat}`);
    expect(r.statusCode).toBe(400);
    expect(m.faux.appels).toHaveLength(0);
  });

  it('refuse la connexion sans clé de chiffrement, avec un message', async () => {
    const m = await monter({ cle: null });
    const r = await m.get('/api/google/connexion');
    expect(r.statusCode).toBe(503);
    expect(r.json().error).toContain('CLE_CHIFFREMENT');
  });
});

describe('client Google', () => {
  const client = (faux = fauxGoogle(), now = () => 0) =>
    createGoogleClient({
      clientId: 'id',
      clientSecret: 'change-me',
      lireRafraichissement: async () => 'rafraichir-change-me',
      fetch: faux.fetch,
      now,
    });
  const URL_ = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

  it('renouvelle l’accès une seule fois pour deux requêtes, puis à expiration', async () => {
    const faux = fauxGoogle();
    let t = 0;
    const c = client(faux, () => t);
    await c.request('GET', URL_);
    await c.request('GET', URL_);
    const jetonsDemandes = () => faux.appels.filter((a) => a.url.includes('oauth2')).length;
    expect(jetonsDemandes()).toBe(1);
    t = 3_600_000;
    await c.request('GET', URL_);
    expect(jetonsDemandes()).toBe(2);
  });

  it('demande une reconnexion quand l’accès est retiré, sans révéler de secret', async () => {
    const faux = fauxGoogle();
    faux.revoquer();
    const e = await client(faux)
      .request('GET', URL_)
      .catch((x: unknown) => x);
    expect(e).toBeInstanceOf(GoogleError);
    expect(e).toMatchObject({ reconnexion: true });
    expect((e as Error).message).not.toContain('change-me');
  });

  it('demande une reconnexion sans jeton et signale une erreur serveur', async () => {
    const sans = createGoogleClient({
      clientId: 'id',
      clientSecret: 'change-me',
      lireRafraichissement: async () => null,
    });
    await expect(sans.request('GET', URL_)).rejects.toMatchObject({ reconnexion: true });
    const faux = fauxGoogle();
    faux.echouer((c) => c.startsWith('/calendar'), 500);
    await expect(client(faux).request('GET', URL_)).rejects.toMatchObject({
      status: 500,
      reconnexion: false,
    });
  });

  it('écrit et relit le jeton', async () => {
    const m = await monter();
    expect(await lireJeton(m.db, CLE)).toBeNull();
    await ecrireJeton(m.db, CLE, 'un');
    await ecrireJeton(m.db, CLE, 'deux');
    expect(await lireJeton(m.db, CLE)).toBe('deux');
  });
});
