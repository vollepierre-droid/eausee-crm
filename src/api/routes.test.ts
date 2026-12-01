import { afterEach, describe, expect, it, vi } from 'vitest';
import { fauxHubspot } from '../../test/faux-hubspot.js';
import { createTestDb } from '../../test/postgres.js';
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';
import { createHubspotClient } from '../connecteurs/hubspot/client.js';
import * as s from '../db/schema.js';

const aFermer: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const f of aFermer.splice(0)) await f();
});
const headers = { host: 'localhost:4600' };
const maintenant = new Date('2026-12-01T12:00:00Z');

async function monter(opts: { jeton?: boolean; reel?: boolean } = {}) {
  const base = await createTestDb();
  const { db } = base;
  const faux = fauxHubspot({ objets: { companies: [{ id: '1', properties: {} }] } });
  const jeton = opts.jeton ?? true;
  const synchro = { maintenant: vi.fn(async () => {}), arreter: () => {} };
  const app = buildApp({
    config: loadConfig({ DATABASE_URL: 'x', REAL_WRITES: opts.reel ? 'on' : 'off' }),
    db,
    hubspot: jeton
      ? createHubspotClient('change-me', { fetch: faux.fetch, sleep: async () => {} })
      : null,
    synchro: jeton ? synchro : null,
    now: () => maintenant,
  });
  aFermer.push(
    () => app.close(),
    () => base.close(),
  );

  const [cave] = await db
    .insert(s.entreprises)
    .values({
      source: 'hubspot',
      sourceId: '1',
      nom: 'Cave Fictive',
      ville: 'Ville-Démo',
      domaineRelation: 'Commercial',
      rythmeContactJours: 30,
    })
    .returning();
  const [labo] = await db
    .insert(s.entreprises)
    .values({ nom: 'Labo Fictif', domaineRelation: 'R&D', rythmeContactJours: 30 })
    .returning();
  const [lou] = await db
    .insert(s.contacts)
    .values({ nom: 'Lou Maquette', entrepriseId: cave!.id })
    .returning();
  await db.insert(s.contactEntreprises).values({ contactId: lou!.id, entrepriseId: cave!.id });
  await db.insert(s.activites).values([
    { type: 'appel', titre: 'Ancien', contactId: lou!.id, at: new Date('2026-09-01T10:00:00Z') },
    {
      type: 'reunion',
      titre: 'Prévue',
      entrepriseId: cave!.id,
      at: new Date('2027-01-10T10:00:00Z'),
    },
    { type: 'note', titre: 'Récent', entrepriseId: labo!.id, at: new Date('2026-11-25T10:00:00Z') },
  ]);
  await db.insert(s.etapes).values([{ id: 'rdv', label: 'Rendez-vous', ordre: 0 }]);
  const [affaire] = await db
    .insert(s.opportunites)
    .values({ titre: 'Station', etape: 'rdv', entrepriseId: cave!.id, montant: 1000 })
    .returning();
  await db
    .insert(s.opportunites)
    .values({ titre: 'Ancienne', etape: 'rdv', entrepriseId: labo!.id, clos: 'gagne' });
  await db.insert(s.taches).values({
    titre: 'Rappeler',
    opportuniteId: affaire!.id,
    echeance: new Date('2026-11-20T09:00:00Z'),
  });

  const get = async (url: string) => (await app.inject({ url, headers })).json();
  const envoyer = (method: 'POST' | 'PATCH' | 'PUT', url: string, payload: object) =>
    app.inject({ method, url, headers, payload });
  const [tache] = await db
    .insert(s.taches)
    .values({
      source: 'hubspot',
      sourceId: '30',
      titre: 'Fournir',
      echeance: new Date('2026-12-01T09:00:00Z'),
    })
    .returning();
  faux.objets('tasks').push({ id: '30', properties: {} });
  return {
    db,
    faux,
    app,
    get,
    envoyer,
    synchro,
    cave: cave!.id,
    lou: lou!.id,
    affaire: affaire!.id,
    tache: tache!.id,
  };
}

describe('lectures', () => {
  it('liste les organisations avec leurs indicateurs', async () => {
    const m = await monter();
    const r = await m.get('/api/organisations');
    expect(r.map((o: { nom: string }) => o.nom)).toEqual(['Cave Fictive', 'Labo Fictif']);
    expect(r[0]).toMatchObject({
      domaine: 'Commercial',
      nbPersonnes: 1,
      dernierEchange: '2026-09-01T10:00:00.000Z',
      refroidit: true,
      joursSansEchange: 91,
      client: false,
      prochaineAction: { texte: 'Rappeler', date: '2026-11-20' },
    });
    expect(r[1]).toMatchObject({ refroidit: false, client: true, affairesGagnees: 1 });
  });

  it.each([
    ['domaine=R%26D', ['Labo Fictif']],
    ['refroidit=1', ['Cave Fictive']],
    ['client=1', ['Labo Fictif']],
    ['q=ville', ['Cave Fictive']],
    ['refroidit=1&domaine=R%26D', []],
  ])('filtre %s', async (filtre, noms) => {
    const m = await monter();
    const r = await m.get(`/api/organisations?${filtre}`);
    expect(r.map((o: { nom: string }) => o.nom)).toEqual(noms);
  });

  it('donne la fiche avec les activités des personnes, la plus récente d’abord', async () => {
    const m = await monter();
    const f = await m.get(`/api/organisations/${m.cave}`);
    expect(f.personnes).toMatchObject([{ nom: 'Lou Maquette' }]);
    expect(f.historique.map((h: { titre: string }) => h.titre)).toEqual(['Prévue', 'Ancien']);
    expect(f.historique[1].personne).toBe('Lou Maquette');
    expect(f.organisation.prochaineActionSaisie).toBeNull();
    expect(f.organisation.prochaineAction.texte).toBe('Rappeler');
    expect(f.affaires).toMatchObject([{ titre: 'Station', etape: 'Rendez-vous', montant: 1000 }]);
  });

  it.each(['00000000-0000-0000-0000-000000000000', 'abc'])('404 pour %s', async (id) => {
    const m = await monter();
    expect((await m.app.inject({ url: `/api/organisations/${id}`, headers })).statusCode).toBe(404);
  });

  it('donne le pipeline ouvert avec le retard', async () => {
    const m = await monter();
    const p = await m.get('/api/pipeline');
    expect(p.etapes).toMatchObject([{ id: 'rdv', label: 'Rendez-vous' }]);
    expect(p.affaires).toMatchObject([
      { titre: 'Station', organisation: 'Cave Fictive', etape: 'rdv', enRetard: true },
    ]);
  });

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
