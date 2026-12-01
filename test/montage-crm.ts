import { afterEach, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createHubspotClient } from '../src/connecteurs/hubspot/client.js';
import * as s from '../src/db/schema.js';
import { fauxHubspot } from './faux-hubspot.js';
import { createTestDb } from './postgres.js';

const aFermer: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const f of aFermer.splice(0)) await f();
});
export const headers = { host: 'localhost:4600' };
export const maintenant = new Date('2026-12-01T12:00:00Z');

export async function monter(opts: { jeton?: boolean; reel?: boolean; objectif?: number } = {}) {
  const base = await createTestDb();
  const { db } = base;
  const faux = fauxHubspot({ objets: { companies: [{ id: '1', properties: {} }] } });
  const jeton = opts.jeton ?? true;
  const synchro = { maintenant: vi.fn(async () => {}), arreter: () => {} };
  const app = buildApp({
    config: loadConfig({
      DATABASE_URL: 'x',
      REAL_WRITES: opts.reel ? 'on' : 'off',
      OBJECTIF_VENTES: opts.objectif ? String(opts.objectif) : '',
    }),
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
