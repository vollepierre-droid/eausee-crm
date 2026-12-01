import type { Db } from '../db/index.js';
import * as s from '../db/schema.js';
import { jourParis } from './regles.js';

export type Contexte = { date: string; texte: string } | null;
export type TacheVue = {
  id: string;
  titre: string;
  type: 'appel' | 'email' | 'tache';
  priorite: 'haute' | 'moyenne' | 'basse' | null;
  domaine: string | null;
  echeance: string | null;
  fait: boolean;
  organisation: { id: string; nom: string } | null;
  contact: { nom: string; telephone: string | null; email: string | null } | null;
  contexte: Contexte;
};

export async function chargerTaches(db: Db) {
  const [taches, entreprises, contacts, activites] = await Promise.all([
    db.select().from(s.taches),
    db.select().from(s.entreprises),
    db.select().from(s.contacts),
    db.select().from(s.activites),
  ]);
  return {
    taches,
    entreprises: new Map(entreprises.map((e) => [e.id, e])),
    contacts: new Map(contacts.map((c) => [c.id, c])),
    activites: activites.sort((a, b) => b.at.getTime() - a.at.getTime()),
  };
}
export type Base = Awaited<ReturnType<typeof chargerTaches>>;

// The last past exchange with any of these records.
export function dernierEchange(
  base: Base,
  e: { entreprises: (string | null)[]; contacts: (string | null)[] },
  maintenant: Date,
): Contexte {
  const a = base.activites.find(
    (x) =>
      x.at <= maintenant &&
      (x.resume || x.titre) &&
      ((x.entrepriseId !== null && e.entreprises.includes(x.entrepriseId)) ||
        (x.contactId !== null && e.contacts.includes(x.contactId))),
  );
  return a ? { date: jourParis(a.at), texte: (a.resume ?? a.titre)! } : null;
}

export function vueTache(base: Base, t: Base['taches'][number], maintenant: Date): TacheVue {
  const contact = t.contactId ? base.contacts.get(t.contactId) : undefined;
  const entrepriseId = t.entrepriseId ?? contact?.entrepriseId ?? null;
  const entreprise = entrepriseId ? base.entreprises.get(entrepriseId) : undefined;
  return {
    id: t.id,
    titre: t.titre,
    type: t.canal,
    priorite: t.priorite,
    domaine: entreprise?.domaineRelation ?? null,
    echeance: t.echeance?.toISOString() ?? null,
    fait: t.faitAt !== null,
    organisation: entreprise ? { id: entreprise.id, nom: entreprise.nom } : null,
    contact: contact
      ? { nom: contact.nom, telephone: contact.telephone, email: contact.email }
      : null,
    contexte: dernierEchange(
      base,
      { entreprises: [entrepriseId], contacts: [t.contactId] },
      maintenant,
    ),
  };
}
