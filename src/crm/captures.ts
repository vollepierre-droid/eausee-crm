import { and, desc, eq, isNull } from 'drizzle-orm';
import type { Proposition } from '../captures/proposition.js';
import { ErreurDemande } from '../connecteurs/hubspot/write.js';
import type { Db } from '../db/index.js';
import * as s from '../db/schema.js';

type Ligne = typeof s.captures.$inferSelect;
export type CaptureVue = {
  id: string;
  type: Ligne['type'];
  texte: string;
  version: number;
  demande: Ligne['demande'];
  proposition: Proposition | null;
  erreur: string | null;
  brouillon: Record<string, unknown> | null;
  ecrit: Record<string, unknown>;
  creeeLe: string;
  demandeeLe: string | null;
  organisation: { id: string; nom: string } | null;
  contact: { id: string; nom: string } | null;
  rendezVous: { id: string; titre: string; debut: string | null } | null;
};

export const CHANGEE = 'Ce texte a changé ailleurs : rouvrez-le.';

export async function vues(db: Db, lignes: Ligne[]): Promise<CaptureVue[]> {
  if (!lignes.length) return [];
  const [entreprises, contacts, rdv] = await Promise.all([
    db.select({ id: s.entreprises.id, nom: s.entreprises.nom }).from(s.entreprises),
    db.select({ id: s.contacts.id, nom: s.contacts.nom }).from(s.contacts),
    db.select().from(s.rendezVous),
  ]);
  return lignes.map((l) => {
    const r = rdv.find((x) => x.id === l.rendezVousId);
    return {
      id: l.id,
      type: l.type,
      texte: l.texte,
      version: l.version,
      demande: l.demande,
      proposition: l.proposition,
      erreur: l.erreur,
      brouillon: l.brouillon,
      ecrit: l.ecrit,
      creeeLe: l.creeeLe.toISOString(),
      demandeeLe: l.demandeeLe?.toISOString() ?? null,
      organisation: entreprises.find((x) => x.id === l.entrepriseId) ?? null,
      contact: contacts.find((x) => x.id === l.contactId) ?? null,
      rendezVous: r ? { id: r.id, titre: r.titre, debut: r.debut?.toISOString() ?? null } : null,
    };
  });
}

export const vue = async (db: Db, ligne: Ligne) => (await vues(db, [ligne]))[0]!;

export async function ouverte(db: Db, id: string): Promise<Ligne> {
  const [l] = await db
    .select()
    .from(s.captures)
    .where(and(eq(s.captures.id, id), isNull(s.captures.traiteeLe)));
  if (!l) throw new ErreurDemande('Texte introuvable ou déjà traité.', 404);
  return l;
}

export async function aTraiter(db: Db): Promise<CaptureVue[]> {
  const lignes = await db
    .select()
    .from(s.captures)
    .where(isNull(s.captures.traiteeLe))
    .orderBy(desc(s.captures.creeeLe));
  return vues(db, lignes);
}

async function exigerOrganisation(db: Db, id: string): Promise<void> {
  const l = await db.select().from(s.entreprises).where(eq(s.entreprises.id, id));
  if (!l.length) throw new ErreurDemande('Fiche inconnue.', 404);
}

// The records of a meeting, for its report.
async function ficheDuRendezVous(db: Db, rendezVousId: string) {
  const r = await db.select().from(s.rendezVous).where(eq(s.rendezVous.id, rendezVousId));
  if (!r.length) throw new ErreurDemande('Rendez-vous inconnu.', 404);
  const [societe] = await db
    .select()
    .from(s.rdvEntreprises)
    .where(eq(s.rdvEntreprises.rendezVousId, rendezVousId));
  const [personne] = await db
    .select({ id: s.contacts.id, entrepriseId: s.contacts.entrepriseId })
    .from(s.rdvContacts)
    .innerJoin(s.contacts, eq(s.contacts.id, s.rdvContacts.contactId))
    .where(eq(s.rdvContacts.rendezVousId, rendezVousId));
  return {
    entrepriseId: societe?.entrepriseId ?? personne?.entrepriseId ?? null,
    contactId: personne?.id ?? null,
  };
}

export async function compteRenduOuvert(db: Db, rendezVousId: string) {
  const [l] = await db
    .select()
    .from(s.captures)
    .where(
      and(
        eq(s.captures.rendezVousId, rendezVousId),
        eq(s.captures.type, 'compte_rendu'),
        isNull(s.captures.traiteeLe),
      ),
    );
  return l ? vue(db, l) : null;
}

export async function creerCapture(
  db: Db,
  maintenant: Date,
  d: {
    type: Ligne['type'];
    texte: string;
    entrepriseId?: string | undefined;
    contactId?: string | undefined;
    rendezVousId?: string | undefined;
  },
): Promise<CaptureVue> {
  const texte = d.texte.trim();
  if (!texte) throw new ErreurDemande('Le texte est vide.');
  if (d.entrepriseId) await exigerOrganisation(db, d.entrepriseId);
  const duRdv = d.rendezVousId ? await ficheDuRendezVous(db, d.rendezVousId) : null;
  const [creee] = await db
    .insert(s.captures)
    .values({
      type: d.type,
      texte,
      rendezVousId: d.rendezVousId ?? null,
      entrepriseId: d.entrepriseId ?? duRdv?.entrepriseId ?? null,
      contactId: d.contactId ?? (d.entrepriseId ? null : (duRdv?.contactId ?? null)),
      creeeLe: maintenant,
    })
    // A meeting has one open report: it is returned as it stands, never overwritten.
    .onConflictDoNothing()
    .returning();
  if (creee) return vue(db, creee);
  const existant = await compteRenduOuvert(db, d.rendezVousId!);
  if (!existant) throw new ErreurDemande('Texte non enregistré.', 409);
  return existant;
}

export async function modifierCapture(
  db: Db,
  id: string,
  d: {
    version: number;
    texte?: string | undefined;
    entrepriseId?: string | null | undefined;
    brouillon?: Record<string, unknown> | null | undefined;
  },
): Promise<CaptureVue> {
  const l = await ouverte(db, id);
  if (l.version !== d.version) throw new ErreurDemande(CHANGEE, 409);
  const texte = d.texte?.trim();
  if (texte === '') throw new ErreurDemande('Le texte est vide.');
  if (d.entrepriseId) await exigerOrganisation(db, d.entrepriseId);
  const nouveauTexte = texte !== undefined && texte !== l.texte;
  const nouvelleFiche = d.entrepriseId !== undefined && d.entrepriseId !== l.entrepriseId;
  const valeurs: Partial<typeof s.captures.$inferInsert> = {
    ...(d.brouillon !== undefined ? { brouillon: d.brouillon } : {}),
    ...(nouveauTexte ? { texte } : {}),
    ...(nouvelleFiche ? { entrepriseId: d.entrepriseId, contactId: null } : {}),
    ...(nouveauTexte || nouvelleFiche
      ? { version: l.version + 1, demande: 'aucune', proposition: null, erreur: null }
      : {}),
  };
  if (!Object.keys(valeurs).length) return vue(db, l);
  const [apres] = await db
    .update(s.captures)
    .set(valeurs)
    .where(and(eq(s.captures.id, id), eq(s.captures.version, d.version)))
    .returning();
  if (!apres) throw new ErreurDemande(CHANGEE, 409);
  return vue(db, apres);
}

// Set aside, never erased.
export async function ecarterCapture(db: Db, id: string, maintenant: Date) {
  await ouverte(db, id);
  await db.update(s.captures).set({ traiteeLe: maintenant }).where(eq(s.captures.id, id));
  return { ecartee: true };
}
