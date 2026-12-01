import type { HsObject } from '../src/connecteurs/hubspot/client.js';
import { createHubspotClient } from '../src/connecteurs/hubspot/client.js';
import { buildApp, type AppDeps } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import * as s from '../src/db/schema.js';
import { reglerEcritures } from '../src/crm/verrou.js';
import { fauxHubspot } from './faux-hubspot.js';
import { createTestDb } from './postgres.js';

// Tuesday 1 December 2026, 13:00 in Paris.
export const MAINTENANT = new Date('2026-12-01T12:00:00Z');
export const le = (jour: string, heure = '09:30') => new Date(`${jour}T${heure}:00+01:00`);
type Base = Awaited<ReturnType<typeof createTestDb>>;

export function fabriques(db: Base['db']) {
  let n = 0;
  const hs = () => ({ source: 'hubspot', sourceId: String(++n) });
  return {
    async organisation(nom: string, v: Partial<typeof s.entreprises.$inferInsert> = {}) {
      return (
        await db
          .insert(s.entreprises)
          .values({ ...hs(), nom, ...v })
          .returning()
      )[0]!;
    },
    async contact(nom: string, v: Partial<typeof s.contacts.$inferInsert> = {}) {
      return (
        await db
          .insert(s.contacts)
          .values({ ...hs(), nom, ...v })
          .returning()
      )[0]!;
    },
    async tache(titre: string, v: Partial<typeof s.taches.$inferInsert> = {}) {
      return (
        await db
          .insert(s.taches)
          .values({ ...hs(), titre, ...v })
          .returning()
      )[0]!;
    },
    async activite(at: Date, v: Partial<typeof s.activites.$inferInsert> = {}) {
      return (
        await db
          .insert(s.activites)
          .values({ ...hs(), type: 'note', at, ...v })
          .returning()
      )[0]!;
    },
    async affaire(titre: string, v: Partial<typeof s.opportunites.$inferInsert> = {}) {
      return (
        await db
          .insert(s.opportunites)
          .values({ ...hs(), titre, etape: 'rdv', ...v })
          .returning()
      )[0]!;
    },
  };
}

const aFermer: (() => Promise<unknown>)[] = [];
export async function fermer() {
  for (const f of aFermer.splice(0).reverse()) await f();
}

export async function base() {
  const b = await createTestDb();
  aFermer.push(() => b.close());
  return { db: b.db, ...fabriques(b.db) };
}

export async function monter(
  opts: {
    reel?: boolean;
    env?: Record<string, string>;
    deps?: Partial<AppDeps>;
    now?: () => Date;
  } = {},
) {
  const b = await base();
  const objets: Record<string, HsObject[]> = {};
  const faux = fauxHubspot({ objets });
  const app = buildApp({
    config: loadConfig({
      DATABASE_URL: 'x',
      REAL_WRITES: opts.reel === false ? 'off' : 'on',
      HUBSPOT_BASE_LEGALE: 'Base de démonstration',
      ...opts.env,
    }),
    db: b.db,
    hubspot: createHubspotClient('change-me', { fetch: faux.fetch, sleep: async () => {} }),
    now: opts.now ?? (() => MAINTENANT),
    ...opts.deps,
  });
  aFermer.push(() => app.close());
  await reglerEcritures(b.db, true);
  const headers = { host: 'localhost:4600' };
  return {
    ...b,
    faux,
    app,
    // The fake HubSpot answers 404 for a record it does not hold.
    connue(type: string, sourceId: string | null) {
      faux.objets(type).push({ id: sourceId!, properties: {} });
    },
    async get(url: string) {
      const r = await app.inject({ url, headers });
      return { statut: r.statusCode, corps: r.json() };
    },
    async post(url: string, payload: object) {
      const r = await app.inject({ method: 'POST', url, headers, payload });
      return { statut: r.statusCode, corps: r.json() };
    },
    async patch(url: string, payload: object) {
      const r = await app.inject({ method: 'PATCH', url, headers, payload });
      return { statut: r.statusCode, corps: r.json() };
    },
    ecritures: () => faux.appels.filter((a) => a.method !== 'GET'),
  };
}
