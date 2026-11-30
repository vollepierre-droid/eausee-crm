import { and, eq, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import type { Db } from '../../db/index.js';
import * as s from '../../db/schema.js';
import { HubspotError, type HsObject, type HubspotClient } from './client.js';
import {
  mapActivite,
  mapAffaire,
  mapContact,
  mapEntreprise,
  mapEtapes,
  mapTache,
  nomDeRepli,
  PROPRIETES,
  type Etape,
  type HsPipeline,
  type TypeHistorique,
} from './mapping.js';

export type SyncReport = { lus: number; crees: number; maj: number; erreurs: string[] };

export const SOURCE = 'hubspot';
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type TableFiche =
  | typeof s.entreprises
  | typeof s.contacts
  | typeof s.opportunites
  | typeof s.taches
  | typeof s.activites;
type Valeurs = Record<string, unknown> & { sourceId: string };

const texteErreur = (e: unknown) => (e instanceof Error ? e.message : String(e));

// Local id of each HubSpot record of a table.
async function identifiants(tx: Tx, table: TableFiche) {
  const lignes = await tx
    .select({ id: table.id, sourceId: table.sourceId })
    .from(table)
    .where(eq(table.source, SOURCE));
  return new Map(lignes.map((l) => [l.sourceId as string, l.id]));
}

// Local ids of the associated records, the primary one first: HubSpot lists a primary
// association twice, once with a type ending in « _unlabeled » and once without.
const lies = (o: HsObject, type: string, ids: Map<string, string>) => {
  const secondaire = (r: { type: string }) => Number(r.type.endsWith('_unlabeled'));
  return [
    ...new Set(
      [...(o.associations?.[type]?.results ?? [])]
        .sort((a, b) => secondaire(a) - secondaire(b))
        .map((r) => ids.get(String(r.id)))
        .filter((id): id is string => !!id),
    ),
  ];
};

type Rattache = { cible: 'entreprise' | 'contact' | 'affaire'; cibleId: string };

async function remplacerRattachements(
  tx: Tx,
  objet: 'tache' | 'activite',
  ficheId: string,
  cibles: Rattache[],
) {
  const t = s.rattachements;
  await tx.delete(t).where(and(eq(t.objet, objet), eq(t.ficheId, ficheId)));
  if (cibles.length) await tx.insert(t).values(cibles.map((c) => ({ objet, ficheId, ...c })));
}

// Inserts or updates one record. `repli` completes what an insert cannot do without.
export async function enregistrer(
  tx: Tx,
  table: TableFiche,
  valeurs: Valeurs,
  repli: Record<string, unknown> = {},
  // Moment the values were read from HubSpot, when they come from a sync.
  luesLe?: Date,
): Promise<{ id: string; cree: boolean; change: boolean }> {
  const ou = and(eq(table.source, SOURCE), eq(table.sourceId, valeurs.sourceId));
  const [connue] = await tx
    .select()
    .from(table as typeof s.contacts)
    .where(ou);
  const { sourceId, ...champs } = valeurs;
  if (!connue) {
    const ligne = { ...repli, ...champs, source: SOURCE, sourceId };
    const [creee] = await tx
      .insert(table as typeof s.contacts)
      .values(ligne as typeof s.contacts.$inferInsert)
      .returning();
    return { id: creee!.id, cree: true, change: false };
  }
  // Written here after the read started: the answer in hand is older, the next pass will tell.
  const perime = luesLe !== undefined && connue.updatedAt >= luesLe;
  if (perime || Object.keys(champs).length === 0) {
    return { id: connue.id, cree: false, change: false };
  }
  const [apres] = await tx
    .update(table as typeof s.contacts)
    .set(champs)
    .where(ou)
    .returning();
  const change = apres!.updatedAt.getTime() !== connue.updatedAt.getTime();
  return { id: connue.id, cree: false, change };
}

// Replaces the links HubSpot gave for one owner; links made elsewhere stay.
async function remplacerLiens<
  T extends typeof s.contactEntreprises | typeof s.affaireContacts | typeof s.affaireEntreprises,
>(
  tx: Tx,
  table: T,
  proprio: { colonne: PgColumn; cle: string; id: string },
  cle: string,
  cibles: string[],
) {
  const t = table as typeof s.contactEntreprises;
  const connus = await tx
    .select()
    .from(t)
    .where(and(eq(proprio.colonne, proprio.id), eq(t.source, SOURCE)));
  for (const lien of connus) {
    const cible = (lien as unknown as Record<string, string>)[cle]!;
    const rang = cibles.indexOf(cible);
    if (rang === -1) await tx.delete(t).where(eq(t.id, lien.id));
    else if (lien.principal !== (rang === 0))
      await tx
        .update(t)
        .set({ principal: rang === 0 })
        .where(eq(t.id, lien.id));
  }
  const deja = new Set(connus.map((l) => (l as unknown as Record<string, string>)[cle]));
  for (const [rang, cible] of cibles.entries()) {
    if (deja.has(cible)) continue;
    await tx
      .insert(t)
      .values({
        [proprio.cle]: proprio.id,
        [cle]: cible,
        principal: rang === 0,
        source: SOURCE,
      } as unknown as typeof s.contactEntreprises.$inferInsert)
      .onConflictDoNothing();
  }
}

export async function remplacerAdresses(
  tx: Tx,
  contactId: string,
  adresses: string[],
  principale: unknown,
) {
  const connues = await tx
    .select()
    .from(s.contactEmails)
    .where(and(eq(s.contactEmails.contactId, contactId), eq(s.contactEmails.source, SOURCE)));
  for (const a of connues) {
    if (!adresses.includes(a.email))
      await tx.delete(s.contactEmails).where(eq(s.contactEmails.id, a.id));
    else if (a.principal !== (a.email === principale))
      await tx
        .update(s.contactEmails)
        .set({ principal: a.email === principale })
        .where(eq(s.contactEmails.id, a.id));
  }
  const deja = new Set(connues.map((a) => a.email));
  for (const email of adresses.filter((a) => !deja.has(a))) {
    await tx
      .insert(s.contactEmails)
      .values({ contactId, email, principal: email === principale, source: SOURCE })
      .onConflictDoNothing();
  }
}

type Appliquer = (tx: Tx, o: HsObject) => Promise<{ cree: boolean; change: boolean } | null>;

export async function syncHubspot(
  db: Db,
  client: HubspotClient,
  opts: { pipelineId: string; now?: () => Date },
): Promise<SyncReport> {
  const maintenant = (opts.now ?? (() => new Date()))();
  const rapport: SyncReport = { lus: 0, crees: 0, maj: 0, erreurs: [] };

  let luesLe = new Date(0);

  // Reads every page first, then applies in one transaction: a failed read changes nothing.
  async function passer(
    type: string,
    proprietes: string[],
    associations: string[],
    preparer: (tx: Tx) => Promise<Appliquer>,
    terminer?: (tx: Tx, objets: HsObject[]) => Promise<void>,
  ) {
    // The database clock, which also dates local writes. Milliseconds: its text form with a
    // short offset is not something JavaScript parses reliably.
    const horloge = await db.execute<{ ms: string }>(
      sql`SELECT floor(extract(epoch FROM clock_timestamp()) * 1000) AS ms`,
    );
    luesLe = new Date(Number(horloge.rows[0]!.ms));
    const objets = await client.list(type, proprietes, associations);
    await db.transaction(async (tx) => {
      const appliquer = await preparer(tx);
      for (const o of objets) {
        try {
          // A savepoint: one unreadable record does not lose the others.
          const r = await tx.transaction((sp) => appliquer(sp, o));
          if (!r) continue;
          rapport.lus += 1;
          if (r.cree) rapport.crees += 1;
          if (r.change) rapport.maj += 1;
        } catch (error) {
          const cause = (error as { cause?: unknown }).cause ?? error;
          rapport.erreurs.push(`${type} ${o.id} : ${texteErreur(cause)}`);
        }
      }
      await terminer?.(tx, objets);
    });
  }

  let bloquee = false;
  try {
    const etapes = await lireEtapes(db, client, opts.pipelineId);
    await lireDomaines(db, client);

    await passer(
      'companies',
      PROPRIETES.companies,
      [],
      async () => (tx, o) =>
        enregistrer(
          tx,
          s.entreprises,
          mapEntreprise(o),
          { nom: nomDeRepli('entreprise', o) },
          luesLe,
        ),
    );

    await passer('contacts', PROPRIETES.contacts, ['companies'], async (tx) => {
      const societes = await identifiants(tx, s.entreprises);
      return async (sp, o) => {
        const { adresses, ...valeurs } = mapContact(o);
        const cibles = lies(o, 'companies', societes);
        const r = await enregistrer(
          sp,
          s.contacts,
          { ...valeurs, entrepriseId: cibles[0] ?? null },
          { nom: nomDeRepli('contact', o) },
          luesLe,
        );
        await remplacerLiens(
          sp,
          s.contactEntreprises,
          { colonne: s.contactEntreprises.contactId, cle: 'contactId', id: r.id },
          'entrepriseId',
          cibles,
        );
        if (adresses) await remplacerAdresses(sp, r.id, adresses, valeurs.email);
        return r;
      };
    });

    const entrees = etapes.flatMap((e) => [
      `hs_v2_date_entered_${e.id}`,
      `hs_date_entered_${e.id}`,
    ]);
    const duPipeline = (o: HsObject) =>
      !o.properties.pipeline || o.properties.pipeline === opts.pipelineId;
    await passer(
      'deals',
      [...PROPRIETES.deals, ...entrees],
      ['companies', 'contacts'],
      async (tx) => {
        const societes = await identifiants(tx, s.entreprises);
        const personnes = await identifiants(tx, s.contacts);
        return async (sp, o) => {
          if (!duPipeline(o)) return null;
          const cs = lies(o, 'companies', societes);
          const ps = lies(o, 'contacts', personnes);
          const r = await enregistrer(
            sp,
            s.opportunites,
            {
              ...mapAffaire(o, etapes),
              entrepriseId: cs[0] ?? null,
              contactId: ps[0] ?? null,
              horsPipeline: false,
            },
            { titre: nomDeRepli('affaire', o), etape: 'inconnue' },
            luesLe,
          );
          await remplacerLiens(
            sp,
            s.affaireEntreprises,
            { colonne: s.affaireEntreprises.opportuniteId, cle: 'opportuniteId', id: r.id },
            'entrepriseId',
            cs,
          );
          await remplacerLiens(
            sp,
            s.affaireContacts,
            { colonne: s.affaireContacts.opportuniteId, cle: 'opportuniteId', id: r.id },
            'contactId',
            ps,
          );
          return r;
        };
      },
      // A deal moved to another pipeline or archived is marked, never deleted.
      async (tx, objets) => {
        const presentes = new Set(objets.filter(duPipeline).map((o) => o.id));
        for (const [sourceId, id] of await identifiants(tx, s.opportunites)) {
          if (!presentes.has(sourceId)) {
            await tx
              .update(s.opportunites)
              .set({ horsPipeline: true })
              .where(eq(s.opportunites.id, id));
          }
        }
      },
    );

    const rattachements = async (tx: Tx) => {
      const societes = await identifiants(tx, s.entreprises);
      const personnes = await identifiants(tx, s.contacts);
      const affaires = await identifiants(tx, s.opportunites);
      return (o: HsObject) => {
        const parType = {
          entreprise: lies(o, 'companies', societes),
          contact: lies(o, 'contacts', personnes),
          affaire: lies(o, 'deals', affaires),
        };
        return {
          colonnes: {
            entrepriseId: parType.entreprise[0] ?? null,
            contactId: parType.contact[0] ?? null,
            opportuniteId: parType.affaire[0] ?? null,
          },
          tous: (Object.keys(parType) as (keyof typeof parType)[]).flatMap((cible) =>
            parType[cible].map((cibleId) => ({ cible, cibleId })),
          ),
        };
      };
    };
    const cibles = ['companies', 'contacts', 'deals'];

    await passer('tasks', PROPRIETES.tasks, cibles, async (tx) => {
      const liens = await rattachements(tx);
      return async (sp, o) => {
        const { colonnes, tous } = liens(o);
        const r = await enregistrer(
          sp,
          s.taches,
          { ...mapTache(o), ...colonnes },
          { titre: nomDeRepli('tache', o) },
          luesLe,
        );
        await remplacerRattachements(sp, 'tache', r.id, tous);
        return r;
      };
    });

    for (const genre of ['notes', 'calls', 'meetings', 'emails'] satisfies TypeHistorique[]) {
      try {
        await passer(genre, PROPRIETES[genre], cibles, async (tx) => {
          const liens = await rattachements(tx);
          return async (sp, o) => {
            const { colonnes, tous } = liens(o);
            const r = await enregistrer(
              sp,
              s.activites,
              { ...mapActivite(genre, o), ...colonnes },
              {},
              luesLe,
            );
            await remplacerRattachements(sp, 'activite', r.id, tous);
            return r;
          };
        });
      } catch (error) {
        // A scope the token lacks must not stop the rest.
        if (!(error instanceof HubspotError && error.status === 403)) throw error;
        rapport.erreurs.push(`${genre} : accès refusé (403)`);
      }
    }
  } catch (error) {
    bloquee = true;
    rapport.erreurs.push(texteErreur(error));
  }

  const etat = {
    derniereTentative: maintenant,
    erreur: rapport.erreurs.length ? rapport.erreurs.slice(-5).join(' · ') : null,
    ...(bloquee ? {} : { dernierSucces: maintenant }),
  };
  await db
    .insert(s.etatsSources)
    .values({ source: SOURCE, ...etat })
    .onConflictDoUpdate({ target: s.etatsSources.source, set: etat });
  return rapport;
}

async function lireEtapes(db: Db, client: HubspotClient, pipelineId: string): Promise<Etape[]> {
  const r = await client.request<{ results: (HsPipeline & { id: string })[] }>(
    'GET',
    '/crm/v3/pipelines/deals',
  );
  const pipeline = r.results.find((p) => p.id === pipelineId);
  if (!pipeline) throw new Error(`Pipeline HubSpot « ${pipelineId} » introuvable`);
  const etapes = mapEtapes(pipeline);
  await db.transaction(async (tx) => {
    await tx.delete(s.etapes);
    if (etapes.length) await tx.insert(s.etapes).values(etapes);
  });
  return etapes;
}

// The list of domains lives in HubSpot once the property exists.
async function lireDomaines(db: Db, client: HubspotClient) {
  let propriete: { options?: { value: string }[] };
  try {
    propriete = await client.request('GET', '/crm/v3/properties/companies/eausee_domaine');
  } catch (error) {
    if (error instanceof HubspotError && error.status === 404) return;
    throw error;
  }
  const valeur = (propriete.options ?? []).map((o) => o.value);
  if (!valeur.length) return;
  await db
    .insert(s.reglages)
    .values({ cle: 'domaines', valeur })
    .onConflictDoUpdate({ target: s.reglages.cle, set: { valeur } });
}
