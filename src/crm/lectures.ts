import { asc, eq } from 'drizzle-orm';
import type { Db } from '../db/index.js';
import * as s from '../db/schema.js';
import { engagementsDe, type EngagementVue } from './engagements.js';
import { estClient, jourParis, prochaineAction, refroidissement } from './regles.js';

export type Prochaine = { texte: string | null; date: string | null };
export type LigneOrganisation = {
  id: string;
  nom: string;
  secteur: string | null;
  ville: string | null;
  domaine: string | null;
  nbPersonnes: number;
  dernierEchange: string | null;
  rythmeJours: number | null;
  refroidit: boolean;
  joursSansEchange: number | null;
  prochaineAction: Prochaine;
  client: boolean;
  affairesGagnees: number;
};
export type Fiche = {
  organisation: LigneOrganisation & {
    contexte: string | null;
    site: string | null;
    // The stored field alone: `prochaineAction` falls back to a task title.
    prochaineActionSaisie: string | null;
  };
  personnes: {
    id: string;
    nom: string;
    fonction: string | null;
    email: string | null;
    telephone: string | null;
    baseLegale: string | null;
    prochaineAction: string | null;
  }[];
  historique: {
    id: string;
    type: string;
    titre: string | null;
    at: string;
    resume: string | null;
    personne: string | null;
  }[];
  affaires: {
    id: string;
    titre: string;
    etape: string;
    montant: number | null;
    echeance: string | null;
  }[];
  engagements: EngagementVue[];
};
export type Pipeline = {
  etapes: (typeof s.etapes.$inferSelect)[];
  affaires: {
    id: string;
    titre: string;
    entrepriseId: string | null;
    organisation: string | null;
    etape: string;
    montant: number | null;
    prochaineAction: Prochaine;
    enRetard: boolean;
  }[];
};
export type Filtres = { domaine?: string; refroidit?: boolean; client?: boolean; q?: string };

// One user, a few thousand rows at most: read the tables and join in memory.
export async function charger(db: Db) {
  const [entreprises, contacts, liens, activites, affaires, affaireLiens, taches, rattaches] =
    await Promise.all([
      db.select().from(s.entreprises),
      db.select().from(s.contacts),
      db.select().from(s.contactEntreprises),
      db.select().from(s.activites),
      db.select().from(s.opportunites),
      db.select().from(s.affaireEntreprises),
      db.select().from(s.taches),
      db.select().from(s.rattachements),
    ]);
  const [etapes, affaireContacts, rendezVous, rdvContacts, rdvEntreprises, rdvAffaires] =
    await Promise.all([
      db.select().from(s.etapes).orderBy(asc(s.etapes.ordre)),
      db.select().from(s.affaireContacts),
      db.select().from(s.rendezVous),
      db.select().from(s.rdvContacts),
      db.select().from(s.rdvEntreprises),
      db.select().from(s.rdvAffaires),
    ]);
  const parFiche = new Map<string, (typeof rattaches)[number][]>();
  for (const r of rattaches) parFiche.set(r.ficheId, [...(parFiche.get(r.ficheId) ?? []), r]);
  return {
    entreprises,
    contacts,
    liens,
    activites,
    affaires,
    affaireLiens,
    taches,
    parFiche,
    etapes,
    affaireContacts,
    rendezVous,
    rdvContacts,
    rdvEntreprises,
    rdvAffaires,
  };
}
export type Tables = Awaited<ReturnType<typeof charger>>;

export function autour(t: Tables, entrepriseId: string) {
  const ids = new Set(
    t.liens.filter((l) => l.entrepriseId === entrepriseId).map((l) => l.contactId),
  );
  const personnes = t.contacts.filter((c) => c.entrepriseId === entrepriseId || ids.has(c.id));
  const idsPersonnes = new Set(personnes.map((p) => p.id));
  const liees = new Set(
    t.affaireLiens.filter((l) => l.entrepriseId === entrepriseId).map((l) => l.opportuniteId),
  );
  const affaires = t.affaires.filter((a) => a.entrepriseId === entrepriseId || liees.has(a.id));
  const idsAffaires = new Set(affaires.map((a) => a.id));
  // The single columns hold the primary link; the others are in `rattachements`.
  const concerne = (x: {
    id: string;
    entrepriseId: string | null;
    contactId: string | null;
    opportuniteId: string | null;
  }) =>
    x.entrepriseId === entrepriseId ||
    (x.contactId !== null && idsPersonnes.has(x.contactId)) ||
    (x.opportuniteId !== null && idsAffaires.has(x.opportuniteId)) ||
    (t.parFiche.get(x.id) ?? []).some((r) =>
      r.cible === 'entreprise'
        ? r.cibleId === entrepriseId
        : (r.cible === 'contact' ? idsPersonnes : idsAffaires).has(r.cibleId),
    );
  return {
    personnes,
    affaires,
    activites: t.activites.filter(concerne).sort((a, b) => b.at.getTime() - a.at.getTime()),
    taches: t.taches.filter(concerne),
  };
}

export function ligne(
  t: Tables,
  e: Tables['entreprises'][number],
  maintenant: Date,
): LigneOrganisation {
  const a = autour(t, e.id);
  // A meeting still to come is not an exchange yet.
  const dernier = a.activites.find((x) => x.at <= maintenant)?.at ?? null;
  const froid = refroidissement({
    rythmeJours: e.rythmeContactJours,
    derniereActivite: dernier,
    creeLe: e.creeSourceLe,
    maintenant,
  });
  const gagnees = a.affaires.filter((x) => x.clos === 'gagne').length;
  return {
    id: e.id,
    nom: e.nom,
    secteur: e.secteur,
    ville: e.ville,
    domaine: e.domaineRelation,
    nbPersonnes: a.personnes.length,
    dernierEchange: dernier?.toISOString() ?? null,
    rythmeJours: e.rythmeContactJours,
    refroidit: froid.refroidit,
    joursSansEchange: froid.jours,
    prochaineAction: prochaineAction({ texte: e.prochaineAction, taches: a.taches }),
    client: estClient(a.affaires),
    affairesGagnees: gagnees,
  };
}

export async function listeOrganisations(
  db: Db,
  filtres: Filtres,
  maintenant: Date,
): Promise<LigneOrganisation[]> {
  const t = await charger(db);
  const q = filtres.q?.trim().toLowerCase();
  return t.entreprises
    .map((e) => ligne(t, e, maintenant))
    .filter(
      (o) =>
        (!filtres.domaine || o.domaine === filtres.domaine) &&
        (!filtres.refroidit || o.refroidit) &&
        (!filtres.client || o.client) &&
        (!q || `${o.nom} ${o.ville ?? ''}`.toLowerCase().includes(q)),
    )
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
}

export function historiqueDe(t: Tables, activites: Tables['activites']): Fiche['historique'] {
  const noms = new Map(t.contacts.map((c) => [c.id, c.nom]));
  return activites.map((x) => ({
    id: x.id,
    type: x.type,
    titre: x.titre,
    at: x.at.toISOString(),
    resume: x.resume,
    personne:
      [x.contactId, ...(t.parFiche.get(x.id) ?? []).map((r) => r.cibleId)]
        .map((id) => (id ? noms.get(id) : undefined))
        .find((nom) => nom !== undefined) ?? null,
  }));
}

export function detailEntreprise(
  t: Tables,
  e: Tables['entreprises'][number],
  maintenant: Date,
): Fiche['organisation'] {
  return {
    ...ligne(t, e, maintenant),
    contexte: e.contexte,
    site: e.domaine,
    prochaineActionSaisie: e.prochaineAction,
  };
}

export async function ficheOrganisation(
  db: Db,
  id: string,
  maintenant: Date,
): Promise<Fiche | null> {
  const t = await charger(db);
  const e = t.entreprises.find((x) => x.id === id);
  if (!e) return null;
  const a = autour(t, e.id);
  const labels = new Map(t.etapes.map((x) => [x.id, x.label]));
  const engagements = await engagementsDe(
    db,
    { entrepriseId: e.id, contacts: new Set(a.personnes.map((p) => p.id)) },
    maintenant,
  );
  return {
    engagements,
    organisation: detailEntreprise(t, e, maintenant),
    personnes: a.personnes
      .sort((x, y) => x.nom.localeCompare(y.nom, 'fr'))
      .map((p) => ({
        id: p.id,
        nom: p.nom,
        fonction: p.fonction,
        email: p.email,
        telephone: p.telephone,
        baseLegale: p.baseLegale,
        prochaineAction: p.prochaineAction,
      })),
    // The historique only names people of this company.
    historique: historiqueDe({ ...t, contacts: a.personnes }, a.activites),
    affaires: a.affaires.map((x) => ({
      id: x.id,
      titre: x.titre,
      etape: x.horsPipeline ? 'Hors du pipeline' : (labels.get(x.etape) ?? x.etape),
      montant: x.montant,
      echeance: x.echeance,
    })),
  };
}

export async function pipeline(db: Db, maintenant: Date): Promise<Pipeline> {
  const [etapes, ouvertes, entreprises, taches] = await Promise.all([
    db.select().from(s.etapes).orderBy(asc(s.etapes.ordre)),
    db.select().from(s.opportunites).orderBy(asc(s.opportunites.titre)),
    db.select({ id: s.entreprises.id, nom: s.entreprises.nom }).from(s.entreprises),
    db.select().from(s.taches),
  ]);
  const noms = new Map(entreprises.map((e) => [e.id, e.nom]));
  const aujourdhui = jourParis(maintenant);
  return {
    etapes,
    affaires: ouvertes
      .filter((a) => a.clos === null && !a.horsPipeline)
      .map((a) => {
        const suite = prochaineAction({
          texte: a.prochaineEtape,
          taches: taches.filter((t) => t.opportuniteId === a.id),
        });
        return {
          id: a.id,
          titre: a.titre,
          entrepriseId: a.entrepriseId,
          organisation: (a.entrepriseId && noms.get(a.entrepriseId)) || null,
          etape: a.etape,
          montant: a.montant,
          prochaineAction: suite,
          enRetard: suite.date !== null && suite.date < aujourdhui,
        };
      }),
  };
}

export async function domainesConnus(db: Db, defaut: string[]): Promise<string[]> {
  const [r] = await db.select().from(s.reglages).where(eq(s.reglages.cle, 'domaines'));
  return Array.isArray(r?.valeur) ? (r.valeur as string[]) : defaut;
}
