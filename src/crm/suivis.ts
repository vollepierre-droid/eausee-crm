import { eq, sql } from 'drizzle-orm';
import { ErreurDemande } from '../connecteurs/hubspot/write.js';
import type { Db } from '../db/index.js';
import * as s from '../db/schema.js';
import { attribution } from './attribution.js';
import type { Tables } from './lectures.js';
import type { EtapeRadar } from './radar.js';

export type Profil = { id: string; nom: string; actif: boolean };
export type Priorite = 'haute' | 'moyenne' | 'basse';
export type TypeFiche = 'entreprise' | 'contact' | 'affaire';
export type SuiviVue = {
  etapeRadar: EtapeRadar | null;
  priorite: Priorite | null;
  apporteur: Profil | null;
  gestionnaire: Profil | null;
  apporteurHerite: boolean;
  auRadar: boolean;
};

const profilVue = (p: Tables['profils'][number]): Profil => ({
  id: p.id,
  nom: p.nom,
  actif: p.actif,
});

// One lookup table per read, so that a screen of many records does not rescan the follow-ups.
const indexes = new WeakMap<Tables, Map<string, Tables['suivis'][number]>>();
const propre = (t: Tables, cible: TypeFiche, id: string | null | undefined) => {
  if (!id) return null;
  let index = indexes.get(t);
  if (!index) {
    index = new Map(t.suivis.map((x) => [`${x.cible}:${x.cibleId}`, x]));
    indexes.set(t, index);
  }
  return index.get(`${cible}:${id}`) ?? null;
};

// The valid meetings of each kind of record: a cancelled or declined one does not count.
export function rendezVousLies(t: Tables) {
  const valides = new Set(
    t.rendezVous.filter((r) => r.statut === 'a_venir' && !r.refuse).map((r) => r.id),
  );
  const ids = <T extends { rendezVousId: string }>(liens: T[], col: (l: T) => string) =>
    new Set(liens.filter((l) => valides.has(l.rendezVousId)).map(col));
  return {
    affaires: ids(t.rdvAffaires, (l) => l.opportuniteId),
    entreprises: ids(t.rdvEntreprises, (l) => l.entrepriseId),
    contacts: ids(t.rdvContacts, (l) => l.contactId),
  };
}

export const prioriteDe = (t: Tables, cible: TypeFiche, id: string): Priorite | null =>
  propre(t, cible, id)?.priorite ?? null;

// What a record carries in the application, with the brought-by inherited down the chain.
export function suiviVue(
  t: Tables,
  e: {
    type: TypeFiche;
    id: string;
    contact?: string | null;
    entreprise?: string | null;
    auRadar: boolean;
  },
): SuiviVue {
  const s0 = propre(t, e.type, e.id);
  const profils = new Map(t.profils.map((p) => [p.id, p]));
  const dit = (id: string | null | undefined) => {
    const p = id ? profils.get(id) : undefined;
    return p ? profilVue(p) : null;
  };
  const a = attribution({
    propre: { apporteur: s0?.apporteurId ?? null, gestionnaire: s0?.gestionnaireId ?? null },
    // Only an opportunity inherits: from its contact, then from its company.
    contact: e.type === 'affaire' ? (propre(t, 'contact', e.contact)?.apporteurId ?? null) : null,
    entreprise:
      e.type === 'affaire' ? (propre(t, 'entreprise', e.entreprise)?.apporteurId ?? null) : null,
  });
  return {
    etapeRadar: s0?.etapeRadar ?? null,
    priorite: s0?.priorite ?? null,
    apporteur: dit(a.apporteur),
    gestionnaire: dit(a.gestionnaire),
    apporteurHerite: a.herite && dit(a.apporteur) !== null,
    auRadar: e.auRadar,
  };
}

export async function listeProfils(db: Db): Promise<Profil[]> {
  const tous = await db.select().from(s.profils);
  return tous.sort((a, b) => a.nom.localeCompare(b.nom, 'fr')).map(profilVue);
}

export async function creerProfil(db: Db, nom: string): Promise<Profil> {
  const net = nom.trim();
  if (!net) throw new ErreurDemande('Indiquez un nom.');
  const [existe] = await db
    .select()
    .from(s.profils)
    .where(sql`lower(${s.profils.nom}) = lower(${net})`);
  if (existe) throw new ErreurDemande('Ce profil existe déjà.', 409);
  const [cree] = await db.insert(s.profils).values({ nom: net }).returning();
  return profilVue(cree!);
}

export async function modifierProfil(
  db: Db,
  id: string,
  d: { nom?: string | undefined; actif?: boolean | undefined },
): Promise<Profil> {
  const [avant] = await db.select().from(s.profils).where(eq(s.profils.id, id));
  if (!avant) throw new ErreurDemande('Profil inconnu.', 404);
  const nom = d.nom?.trim();
  if (nom === '') throw new ErreurDemande('Indiquez un nom.');
  if (nom && nom.toLowerCase() !== avant.nom.toLowerCase()) {
    const [autre] = await db
      .select()
      .from(s.profils)
      .where(sql`lower(${s.profils.nom}) = lower(${nom})`);
    if (autre) throw new ErreurDemande('Ce profil existe déjà.', 409);
  }
  const valeurs = { ...(nom ? { nom } : {}), ...(d.actif !== undefined ? { actif: d.actif } : {}) };
  if (!Object.keys(valeurs).length) return profilVue(avant);
  const [apres] = await db.update(s.profils).set(valeurs).where(eq(s.profils.id, id)).returning();
  return profilVue(apres!);
}

export async function exigerProfil(db: Db, id: string | null | undefined): Promise<void> {
  if (!id) return;
  const [p] = await db.select({ id: s.profils.id }).from(s.profils).where(eq(s.profils.id, id));
  if (!p) throw new ErreurDemande('Profil inconnu.');
}

const TABLES = { entreprise: s.entreprises, contact: s.contacts, affaire: s.opportunites } as const;

export type Changement = {
  etapeRadar?: EtapeRadar | null | undefined;
  priorite?: Priorite | null | undefined;
  apporteurId?: string | null | undefined;
  gestionnaireId?: string | null | undefined;
};

// Only the fields present change; null clears one. Nothing is written for an unknown record
// or profile.
export async function regler(db: Db, type: TypeFiche, id: string, c: Changement): Promise<void> {
  const table = TABLES[type];
  const [fiche] = await db.select({ id: table.id }).from(table).where(eq(table.id, id));
  if (!fiche) throw new ErreurDemande('Fiche inconnue.', 404);
  await exigerProfil(db, c.apporteurId);
  await exigerProfil(db, c.gestionnaireId);
  const valeurs = Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined));
  if (!Object.keys(valeurs).length) return;
  await db
    .insert(s.suivis)
    .values({ cible: type, cibleId: id, ...valeurs })
    .onConflictDoUpdate({ target: [s.suivis.cible, s.suivis.cibleId], set: valeurs });
}

export async function enregistrerPassage(
  db: Db,
  p: { opportuniteId: string; etape: string; auteurId: string | null },
): Promise<void> {
  await db.insert(s.passages).values(p);
}
