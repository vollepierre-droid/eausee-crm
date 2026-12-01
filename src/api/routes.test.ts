import { describe, expect, it } from 'vitest';
import { headers, maintenant, monter } from '../../test/montage-crm.js';
import * as s from '../db/schema.js';

describe('lectures', () => {
  it('décrit l’état des sources et des verrous', async () => {
    const m = await monter();
    expect(await m.get('/api/etat')).toMatchObject({
      sources: [
        { source: 'hubspot', connecte: true, etat: 'jamais' },
        { source: 'google', connecte: false },
      ],
      ecritures: { serveur: false, reglage: false, reelles: false },
    });
    await m.db.insert(s.etatsSources).values({
      source: 'hubspot',
      derniereTentative: maintenant,
      dernierSucces: new Date('2026-11-30T08:00:00Z'),
      erreur: 'panne',
    });
    expect((await m.get('/api/etat')).sources[0]).toMatchObject({
      etat: 'erreur',
      message: 'panne',
      dernierSucces: '2026-11-30T08:00:00.000Z',
    });
    expect((await m.get('/api/etat')).domaines).toHaveLength(6);
    await m.db.insert(s.reglages).values({ cle: 'domaines', valeur: ['A'] });
    expect((await m.get('/api/etat')).domaines).toEqual(['A']);
  });
});

describe('sources', () => {
  it('lit l’état de chaque source par son nom', async () => {
    const m = await monter();
    await m.db
      .insert(s.etatsSources)
      .values({ source: 'google', derniereTentative: maintenant, erreur: 'panne Google' });
    await m.db
      .insert(s.etatsSources)
      .values({ source: 'hubspot', derniereTentative: maintenant, dernierSucces: maintenant });
    const { sources } = await m.get('/api/etat');
    expect(sources).toMatchObject([
      { source: 'hubspot', etat: 'a_jour' },
      { source: 'google', connecte: false, etat: 'jamais' },
    ]);
    await m.db.insert(s.jetons).values({ fournisseur: 'google', secret: 'x' });
    expect((await m.get('/api/etat')).sources[1]).toMatchObject({
      connecte: true,
      etat: 'erreur',
      message: 'panne Google',
    });
  });
});

describe('écritures', () => {
  it('verrous fermés : simulation sans appel', async () => {
    const m = await monter();
    const r = await m.envoyer('PATCH', `/api/organisations/${m.cave}`, { prochaineAction: 'x' });
    expect(r.json()).toEqual({ simulation: true });
    expect(m.faux.appels).toHaveLength(0);
  });

  it('ouvre le réglage puis écrit', async () => {
    const m = await monter({ reel: true });
    expect(
      (await m.envoyer('PUT', '/api/reglages/ecritures', { actif: true })).json().reelles,
    ).toBe(true);
    const r = await m.envoyer('PATCH', `/api/organisations/${m.cave}`, { prochaineAction: 'x' });
    expect(r.json()).toEqual({ simulation: false, id: m.cave });
  });

  it.each([
    ['PATCH', 'organisations/:cave', { rythmeContactJours: -1 }],
    ['PATCH', 'organisations/:cave', { inconnu: 'x' }],
    ['POST', 'notes', { cible: { type: 'autre', id: 'x' }, texte: 'a' }],
    ['POST', 'affaires/:affaire/etape', { etape: 'zzz' }],
  ] as const)('400 pour %s %s %j', async (method, chemin, corps) => {
    const m = await monter({ reel: true });
    const url = `/api/${chemin.replace(':cave', m.cave).replace(':affaire', m.affaire)}`;
    const r = await m.envoyer(method, url, corps);
    expect(r.statusCode).toBe(400);
    expect(typeof r.json().error).toBe('string');
  });

  it('502 quand HubSpot refuse', async () => {
    const m = await monter({ reel: true });
    await m.envoyer('PUT', '/api/reglages/ecritures', { actif: true });
    m.faux.echouer('/crm', 400);
    const r = await m.envoyer('PATCH', `/api/organisations/${m.cave}`, { prochaineAction: 'x' });
    expect(r.statusCode).toBe(502);
    expect(r.json().error).toContain('HubSpot');
  });

  it('503 sans jeton', async () => {
    const m = await monter({ jeton: false });
    expect(
      (await m.envoyer('PATCH', `/api/organisations/${m.cave}`, { prochaineAction: 'x' }))
        .statusCode,
    ).toBe(503);
    expect((await m.envoyer('POST', '/api/synchro', {})).statusCode).toBe(503);
    expect((await m.get('/api/etat')).sources[0]).toMatchObject({
      connecte: false,
      etat: 'jamais',
    });
  });

  it('relance la synchro à la demande', async () => {
    const m = await monter();
    expect((await m.envoyer('POST', '/api/synchro', {})).statusCode).toBe(200);
    expect(m.synchro.maintenant).toHaveBeenCalled();
  });
});

describe('routes des tâches', () => {
  const ouvrir = async () => {
    const m = await monter({ reel: true });
    await m.envoyer('PUT', '/api/reglages/ecritures', { actif: true });
    return m;
  };

  it('marque fait et crée', async () => {
    const m = await ouvrir();
    expect((await m.envoyer('POST', `/api/taches/${m.tache}/fait`, {})).statusCode).toBe(200);
    const r = await m.envoyer('POST', '/api/taches', {
      titre: 'x',
      type: 'email',
      echeance: '2026-12-03T09:00:00.000Z',
    });
    expect(r.json()).toMatchObject({ simulation: false });
  });

  it('reporte au prochain jour ouvré quand aucune date n’est donnée', async () => {
    const m = await ouvrir();
    await m.envoyer('POST', `/api/taches/${m.tache}/reporter`, {});
    // « maintenant » est le mardi 1er décembre : report au mercredi 9 h 30 à Paris.
    expect(m.faux.appels.at(-1)!.body).toEqual({
      properties: { hs_timestamp: '2026-12-02T08:30:00.000Z' },
    });
  });

  it('refuse une date invalide', async () => {
    const m = await ouvrir();
    const r = await m.envoyer('POST', `/api/taches/${m.tache}/reporter`, { echeance: 'demain' });
    expect(r.statusCode).toBe(400);
  });
});

describe('journée et agenda', () => {
  it('répondent', async () => {
    const m = await monter();
    expect(await m.get('/api/journee')).toMatchObject({
      jour: '2026-12-01',
      mode: expect.any(String),
    });
    expect((await m.get('/api/agenda?du=2026-11-30&au=2026-12-06')).taches).toBeInstanceOf(Array);
  });
  it.each([
    'du=2026-12-06&au=2026-11-30',
    'du=2026-01-01&au=2026-12-31',
    'du=hier&au=2026-12-01',
    '',
  ])('refuse la période « %s »', async (q) => {
    const m = await monter();
    expect((await m.app.inject({ url: `/api/agenda?${q}`, headers })).statusCode).toBe(400);
  });
  it('montre un échec d’écriture des blocs sur la source Google', async () => {
    const m = await monter();
    await m.db.insert(s.jetons).values({ fournisseur: 'google', secret: 'x' });
    await m.db.insert(s.reglages).values({ cle: 'blocs_erreur', valeur: 'Google a répondu 500' });
    expect((await m.get('/api/etat')).sources[1]).toMatchObject({
      etat: 'erreur',
      message: 'Blocs non écrits : Google a répondu 500',
    });
  });
});
