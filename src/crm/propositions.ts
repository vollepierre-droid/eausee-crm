import { and, eq, isNull, lt, sql } from 'drizzle-orm';
import { consigne, type FicheConsigne } from '../captures/consigne.js';
import { lireProposition, SCHEMA_JSON } from '../captures/proposition.js';
import type { Db } from '../db/index.js';
import * as s from '../db/schema.js';
import { ouverte, vue } from './captures.js';
import { autour, charger } from './lectures.js';
import { jourParis } from './regles.js';

const DELAI_MS = 3 * 60_000;
const PRESENCE_MS = 30_000;
const VU = 'executant_vu';
const INUTILISABLE = 'La réponse de Claude est inutilisable.';

export type Demande = {
  id: string;
  version: number;
  systeme: string;
  entree: string;
  schema: object;
};
export type EtatExecutant = { vu: string | null; disponible: boolean };

export async function demander(db: Db, id: string, maintenant: Date) {
  const l = await ouverte(db, id);
  if (l.demande === 'en_attente' || l.demande === 'en_cours') return vue(db, l);
  const [apres] = await db
    .update(s.captures)
    .set({
      demande: 'en_attente',
      demandeeLe: maintenant,
      priseLe: null,
      proposition: null,
      erreur: null,
    })
    .where(eq(s.captures.id, id))
    .returning();
  return vue(db, apres!);
}

export async function expirer(db: Db, maintenant: Date): Promise<void> {
  await db
    .update(s.captures)
    .set({ demande: 'echec', erreur: 'Claude n’a pas répondu à temps.' })
    .where(
      and(
        eq(s.captures.demande, 'en_cours'),
        lt(s.captures.priseLe, new Date(maintenant.getTime() - DELAI_MS)),
      ),
    );
}

// Names, roles and the last exchanges: no address, no phone number, no amount.
async function fiche(
  db: Db,
  l: typeof s.captures.$inferSelect,
  maintenant: Date,
): Promise<FicheConsigne> {
  const tables = await charger(db);
  const societe = tables.entreprises.find((x) => x.id === l.entrepriseId);
  const voisins = societe ? autour(tables, societe.id) : null;
  const personnes = voisins?.personnes ?? tables.contacts.filter((c) => c.id === l.contactId);
  const activites =
    voisins?.activites ??
    tables.activites
      .filter((a) => l.contactId && a.contactId === l.contactId)
      .sort((a, b) => b.at.getTime() - a.at.getTime());
  let rendezVous: FicheConsigne['rendezVous'] = null;
  if (l.rendezVousId) {
    const [r] = await db.select().from(s.rendezVous).where(eq(s.rendezVous.id, l.rendezVousId));
    const liens = await db
      .select()
      .from(s.rdvContacts)
      .where(eq(s.rdvContacts.rendezVousId, l.rendezVousId));
    if (r) {
      rendezVous = {
        titre: r.titre,
        participants: liens.flatMap(
          (x) => tables.contacts.find((c) => c.id === x.contactId)?.nom ?? [],
        ),
      };
    }
  }
  return {
    organisation: societe?.nom ?? null,
    contacts: personnes.slice(0, 30).map((p) => ({ nom: p.nom, fonction: p.fonction })),
    echanges: activites
      .filter((a) => a.at <= maintenant && (a.resume || a.titre))
      .slice(0, 3)
      .map((a) => ({
        date: jourParis(a.at),
        texte: (a.resume || a.titre)!.slice(0, 1000),
      })),
    rendezVous,
  };
}

// The oldest waiting request, taken in one statement: two callers never get the same.
export async function prendre(db: Db, maintenant: Date): Promise<Demande | null> {
  await db
    .insert(s.reglages)
    .values({ cle: VU, valeur: maintenant.toISOString() })
    .onConflictDoUpdate({ target: s.reglages.cle, set: { valeur: maintenant.toISOString() } });
  await expirer(db, maintenant);
  const prise = await db.execute<{ id: string }>(sql`
    UPDATE captures SET demande = 'en_cours', prise_le = ${maintenant.toISOString()}
    WHERE id = (
      SELECT id FROM captures WHERE demande = 'en_attente' AND traitee_le IS NULL
      ORDER BY demandee_le FOR UPDATE SKIP LOCKED LIMIT 1)
    RETURNING id`);
  const id = prise.rows[0]?.id;
  if (!id) return null;
  const l = await ouverte(db, id);
  return {
    id,
    version: l.version,
    ...consigne({
      aujourdhui: jourParis(maintenant),
      type: l.type,
      texte: l.texte,
      fiche: await fiche(db, l, maintenant),
    }),
    schema: SCHEMA_JSON,
  };
}

// Ignored when the text moved on, was set aside, or the request expired meanwhile.
export async function rendre(
  db: Db,
  maintenant: Date,
  d: { id: string; version: number; proposition?: unknown; erreur?: string | undefined },
): Promise<{ accepte: boolean }> {
  await expirer(db, maintenant);
  let valeurs: Partial<typeof s.captures.$inferInsert>;
  try {
    if (d.erreur) throw new Error(d.erreur);
    valeurs = { demande: 'prete', proposition: lireProposition(d.proposition), erreur: null };
  } catch {
    valeurs = { demande: 'echec', proposition: null, erreur: d.erreur || INUTILISABLE };
  }
  const r = await db
    .update(s.captures)
    .set(valeurs)
    .where(
      and(
        eq(s.captures.id, d.id),
        eq(s.captures.version, d.version),
        eq(s.captures.demande, 'en_cours'),
        isNull(s.captures.traiteeLe),
      ),
    )
    .returning({ id: s.captures.id });
  return { accepte: r.length === 1 };
}

export async function etatExecutant(db: Db, maintenant: Date): Promise<EtatExecutant> {
  await expirer(db, maintenant);
  const [r] = await db.select().from(s.reglages).where(eq(s.reglages.cle, VU));
  const vu = typeof r?.valeur === 'string' ? r.valeur : null;
  const present = vu !== null && maintenant.getTime() - Date.parse(vu) < PRESENCE_MS;
  const [occupe] = await db
    .select({ id: s.captures.id })
    .from(s.captures)
    .where(eq(s.captures.demande, 'en_cours'))
    .limit(1);
  return { vu, disponible: present || occupe !== undefined };
}
