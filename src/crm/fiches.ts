import type { Db } from '../db/index.js';
import { positionCycle, principale, type Position } from './cycle.js';
import { adresseCommeNom, sansAccents } from './doublons.js';
import { engagementsDe, type EngagementVue } from './engagements.js';
import {
  autour,
  charger,
  detailEntreprise,
  historiqueDe,
  ligne,
  type Fiche,
  type LigneOrganisation,
  type Prochaine,
  type Tables,
} from './lectures.js';
import { auRadar, etapeRadarDe, type EtapeRadar } from './radar.js';
import { jourParis, prochaineAction } from './regles.js';
import {
  prioriteDe,
  rendezVousLies,
  suiviVue,
  type Priorite,
  type SuiviVue,
  type TypeFiche,
} from './suivis.js';
import { vueTache, type Base, type TacheVue } from './taches.js';

export type Ref = { id: string; nom: string };
export type LigneEntreprise = LigneOrganisation & {
  priorite: Priorite | null;
  auRadar: boolean;
  position: Position;
  contacts: Ref[];
  opportunites: number;
};
export type LigneContact = {
  priorite: Priorite | null;
  auRadar: boolean;
  id: string;
  nom: string;
  fonction: string | null;
  email: string | null;
  telephone: string | null;
  entreprise: Ref | null;
  position: Position;
  dernierEchange: string | null;
  incomplet: boolean;
};
export type LigneOpportunite = {
  priorite: Priorite | null;
  auRadar: boolean;
  id: string;
  titre: string;
  entreprise: Ref | null;
  contact: Ref | null;
  // HubSpot stage id: its label, when open, is in `position`.
  etape: string;
  position: Position;
  horsPipeline: boolean;
  clos: 'gagne' | 'perdu' | null;
  montant: number | null;
  echeance: string | null;
  prochaineAction: Prochaine;
  enRetard: boolean;
};
export type Maillon = { principal: Ref | null; autres: number };
export type FicheCommune = {
  type: 'entreprise' | 'contact' | 'affaire';
  id: string;
  nom: string;
  position: Position;
  chaine: { entreprise: Maillon; contact: Maillon; opportunite: Maillon; activites: number };
  liens: { entreprises: Ref[]; contacts: Ref[]; opportunites: (Ref & { position: Position })[] };
  activites: TacheVue[];
  reunions: { id: string; titre: string; debut: string; compteRendu: boolean }[];
  historique: Fiche['historique'];
  engagements: EngagementVue[];
  suivi: SuiviVue;
};
export type FicheDetail = FicheCommune &
  (
    | { type: 'entreprise'; entreprise: Fiche['organisation'] }
    | {
        type: 'contact';
        contact: LigneContact & {
          baseLegale: string | null;
          prochaineAction: string | null;
          domaineRelation: string | null;
          rythmeContactJours: number | null;
        };
      }
    | {
        type: 'affaire';
        opportunite: LigneOpportunite & { motif: string | null; prochaineEtape: string | null };
      }
  );

type Contact = Tables['contacts'][number];
type Opportunite = Tables['affaires'][number];
type Activite = Tables['activites'][number];
type Tache = Tables['taches'][number];
type Cible = 'contact' | 'affaire';

const parNom = <T extends { nom: string }>(liste: T[]) =>
  liste.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
const ref = (x: { id: string; nom: string }): Ref => ({ id: x.id, nom: x.nom });
const refAffaire = (a: Opportunite): Ref => ({ id: a.id, nom: a.titre });

// The primary link of the column first, then the links marked primary, then by name.
function ordonner(
  colonne: string | null,
  liens: { id: string; principal: boolean }[],
  noms: Map<string, string>,
): Ref[] {
  const ids = [...new Set([...(colonne ? [colonne] : []), ...liens.map((l) => l.id)])].filter(
    (id) => noms.has(id),
  );
  const rang = (id: string) =>
    id === colonne ? 0 : liens.some((l) => l.id === id && l.principal) ? 1 : 2;
  return ids
    .map((id) => ({ id, nom: noms.get(id)! }))
    .sort((a, b) => rang(a.id) - rang(b.id) || a.nom.localeCompare(b.nom, 'fr'));
}

export function annuaire(t: Tables) {
  return {
    entreprises: new Map(t.entreprises.map((e) => [e.id, e.nom])),
    contacts: new Map(t.contacts.map((c) => [c.id, c.nom])),
  };
}
export type Annuaire = ReturnType<typeof annuaire>;

const entreprisesDuContact = (t: Tables, a: Annuaire, c: Contact) =>
  ordonner(
    c.entrepriseId,
    t.liens
      .filter((l) => l.contactId === c.id)
      .map((l) => ({ id: l.entrepriseId, principal: l.principal })),
    a.entreprises,
  );
const entreprisesDeAffaire = (t: Tables, a: Annuaire, o: Opportunite) =>
  ordonner(
    o.entrepriseId,
    t.affaireLiens
      .filter((l) => l.opportuniteId === o.id)
      .map((l) => ({ id: l.entrepriseId, principal: l.principal })),
    a.entreprises,
  );
const contactsDeAffaire = (t: Tables, a: Annuaire, o: Opportunite) =>
  ordonner(
    o.contactId,
    t.affaireContacts
      .filter((l) => l.opportuniteId === o.id)
      .map((l) => ({ id: l.contactId, principal: l.principal })),
    a.contacts,
  );
const affairesDuContact = (t: Tables, contactId: string) => {
  const liees = new Set(
    t.affaireContacts.filter((l) => l.contactId === contactId).map((l) => l.opportuniteId),
  );
  return t.affaires.filter((o) => o.contactId === contactId || liees.has(o.id));
};

// What names this record itself, in its columns or in `rattachements`.
const concerne =
  (t: Tables, cible: Cible, id: string) =>
  (x: { id: string; contactId: string | null; opportuniteId: string | null }) =>
    (cible === 'contact' ? x.contactId : x.opportuniteId) === id ||
    (t.parFiche.get(x.id) ?? []).some((r) => r.cible === cible && r.cibleId === id);

const dernierPasse = (activites: Activite[], maintenant: Date) =>
  activites
    .filter((x) => x.at <= maintenant)
    .sort((a, b) => b.at.getTime() - a.at.getTime())[0]
    ?.at.toISOString() ?? null;

type RendezVousLies = ReturnType<typeof rendezVousLies>;

// A deal past the first open stage is in the pipeline, with or without a meeting the calendar
// still holds: the calendar only reaches back a few days.
function avancee(t: Tables, o: Opportunite) {
  const ouvertes = t.etapes.filter((e) => !e.clos);
  const premiere = Math.min(...ouvertes.map((e) => e.ordre));
  const sienne = ouvertes.find((e) => e.id === o.etape);
  return sienne !== undefined && sienne.ordre > premiere;
}

function radarAffaire(t: Tables, a: Annuaire, o: Opportunite, rv: RendezVousLies) {
  return auRadar({
    clos: o.clos,
    horsPipeline: o.horsPipeline,
    aRendezVous:
      avancee(t, o) ||
      rv.affaires.has(o.id) ||
      entreprisesDeAffaire(t, a, o).some((x) => rv.entreprises.has(x.id)) ||
      contactsDeAffaire(t, a, o).some((x) => rv.contacts.has(x.id)),
  });
}
// Who is linked to whom, built once: the Radar looks at every record.
function indexer(t: Tables) {
  const ajouter = (m: Map<string, Set<string>>, cle: string, valeur: string) =>
    m.set(cle, (m.get(cle) ?? new Set()).add(valeur));
  const personnes = new Map<string, Set<string>>();
  const entreprisesDe = new Map<string, Set<string>>();
  for (const c of t.contacts) {
    if (c.entrepriseId) {
      ajouter(personnes, c.entrepriseId, c.id);
      ajouter(entreprisesDe, c.id, c.entrepriseId);
    }
  }
  for (const l of t.liens) {
    ajouter(personnes, l.entrepriseId, l.contactId);
    ajouter(entreprisesDe, l.contactId, l.entrepriseId);
  }
  const parId = new Map(t.affaires.map((o) => [o.id, o]));
  const affairesE = new Map<string, Set<string>>();
  const affairesC = new Map<string, Set<string>>();
  for (const o of t.affaires) {
    if (o.entrepriseId) ajouter(affairesE, o.entrepriseId, o.id);
    if (o.contactId) ajouter(affairesC, o.contactId, o.id);
  }
  for (const l of t.affaireLiens) ajouter(affairesE, l.entrepriseId, l.opportuniteId);
  for (const l of t.affaireContacts) ajouter(affairesC, l.contactId, l.opportuniteId);
  const liste = <T>(m: Map<string, Set<string>>, id: string, vers: (x: string) => T) =>
    [...(m.get(id) ?? [])].map(vers);
  return {
    personnes: (e: string) => liste(personnes, e, (id) => id),
    entreprisesDe: (c: string) => liste(entreprisesDe, c, (id) => id),
    affairesE: (e: string) => liste(affairesE, e, (id) => parId.get(id)!),
    affairesC: (c: string) => liste(affairesC, c, (id) => parId.get(id)!),
  };
}
type Index = ReturnType<typeof indexer>;

const rencontree = (e: string, rv: RendezVousLies, ix: Index) =>
  rv.entreprises.has(e) ||
  ix.personnes(e).some((c) => rv.contacts.has(c)) ||
  ix.affairesE(e).some((o) => rv.affaires.has(o.id));
const aGagne = (e: string, ix: Index) => ix.affairesE(e).some((o) => o.clos === 'gagne');

function radarEntreprise(id: string, rv: RendezVousLies, ix: Index) {
  return auRadar({
    type: 'entreprise',
    aRendezVous: rencontree(id, rv, ix),
    aGagne: aGagne(id, ix),
  });
}
// A person is at the Radar only if neither they nor their companies were met or won.
function radarContact(c: Contact, rv: RendezVousLies, ix: Index) {
  const affaires = ix.affairesC(c.id);
  const entreprises = ix.entreprisesDe(c.id);
  return auRadar({
    type: 'contact',
    aRendezVous:
      rv.contacts.has(c.id) ||
      affaires.some((o) => rv.affaires.has(o.id)) ||
      entreprises.some((e) => rencontree(e, rv, ix)),
    aGagne: affaires.some((o) => o.clos === 'gagne') || entreprises.some((e) => aGagne(e, ix)),
  });
}

function ligneContact(
  t: Tables,
  a: Annuaire,
  c: Contact,
  maintenant: Date,
  rv: RendezVousLies = rendezVousLies(t),
  ix: Index = indexer(t),
): LigneContact {
  const entreprise = entreprisesDuContact(t, a, c)[0] ?? null;
  return {
    priorite: prioriteDe(t, 'contact', c.id),
    auRadar: radarContact(c, rv, ix),
    id: c.id,
    nom: c.nom,
    fonction: c.fonction,
    email: c.email,
    telephone: c.telephone,
    entreprise,
    position: positionCycle(affairesDuContact(t, c.id), t.etapes),
    dernierEchange: dernierPasse(t.activites.filter(concerne(t, 'contact', c.id)), maintenant),
    incomplet: !entreprise || adresseCommeNom(c.nom),
  };
}

function ligneOpportunite(
  t: Tables,
  a: Annuaire,
  o: Opportunite,
  maintenant: Date,
  rv: RendezVousLies = rendezVousLies(t),
): LigneOpportunite {
  const suite = prochaineAction({
    texte: o.prochaineEtape,
    taches: t.taches.filter(concerne(t, 'affaire', o.id)),
  });
  return {
    priorite: prioriteDe(t, 'affaire', o.id),
    auRadar: radarAffaire(t, a, o, rv),
    id: o.id,
    titre: o.titre,
    entreprise: entreprisesDeAffaire(t, a, o)[0] ?? null,
    contact: contactsDeAffaire(t, a, o)[0] ?? null,
    etape: o.etape,
    position: positionCycle([o], t.etapes),
    horsPipeline: o.horsPipeline,
    clos: o.clos,
    montant: o.montant,
    echeance: o.echeance,
    prochaineAction: suite,
    enRetard: o.clos === null && suite.date !== null && suite.date < jourParis(maintenant),
  };
}

export async function listeEntreprises(db: Db, q: string | undefined, maintenant: Date) {
  const t = await charger(db);
  const cherche = sansAccents(q ?? '');
  const rv = rendezVousLies(t);
  const ix = indexer(t);
  return parNom(
    t.entreprises
      .filter((e) => sansAccents(`${e.nom} ${e.ville ?? ''}`).includes(cherche))
      .map((e): LigneEntreprise => {
        const autourDe = autour(t, e.id);
        return {
          ...ligne(t, e, maintenant, autourDe),
          priorite: prioriteDe(t, 'entreprise', e.id),
          auRadar: radarEntreprise(e.id, rv, ix),
          position: positionCycle(autourDe.affaires, t.etapes),
          contacts: parNom(autourDe.personnes.map(ref)),
          opportunites: autourDe.affaires.filter((o) => o.clos === null && !o.horsPipeline).length,
        };
      }),
  );
}

export async function listeContacts(db: Db, q: string | undefined, maintenant: Date) {
  const t = await charger(db);
  const a = annuaire(t);
  const rv = rendezVousLies(t);
  const ix = indexer(t);
  const cherche = sansAccents(q ?? '');
  return parNom(
    t.contacts
      .filter((c) => sansAccents(`${c.nom} ${c.email ?? ''}`).includes(cherche))
      .map((c) => ligneContact(t, a, c, maintenant, rv, ix)),
  );
}

export async function listeOpportunites(db: Db, q: string | undefined, maintenant: Date) {
  const t = await charger(db);
  const a = annuaire(t);
  const rv = rendezVousLies(t);
  const cherche = sansAccents(q ?? '');
  return t.affaires
    .filter((o) => sansAccents(o.titre).includes(cherche))
    .map((o) => ligneOpportunite(t, a, o, maintenant, rv))
    .sort((x, y) => x.titre.localeCompare(y.titre, 'fr'));
}

// What the three records share, from the records linked to the one being read.
function commune(
  t: Tables,
  e: {
    type: FicheCommune['type'];
    soi: Ref;
    entreprises: Ref[];
    contacts: Ref[];
    affaires: Opportunite[];
    taches: Tache[];
    activites: Activite[];
    rendezVous: Set<string>;
    engagements: EngagementVue[];
    maintenant: Date;
    suivi: SuiviVue;
  },
): FicheCommune {
  const seule = e.type === 'affaire' ? e.affaires[0]! : null;
  const tete = seule ?? principale(e.affaires, t.etapes) ?? e.affaires[0] ?? null;
  const maillon = (type: FicheCommune['type'], liste: Ref[], premier = liste[0]): Maillon =>
    e.type === type
      ? { principal: e.soi, autres: 0 }
      : { principal: premier ?? null, autres: Math.max(liste.length - 1, 0) };
  const base: Base = {
    taches: t.taches,
    entreprises: new Map(t.entreprises.map((x) => [x.id, x])),
    contacts: new Map(t.contacts.map((x) => [x.id, x])),
    activites: [...t.activites].sort((a, b) => b.at.getTime() - a.at.getTime()),
  };
  const ouvertes = e.taches
    .filter((x) => !x.faitAt)
    .sort((a, b) => (a.echeance?.getTime() ?? Infinity) - (b.echeance?.getTime() ?? Infinity));
  const affaires = e.affaires.map((o) => ({
    ...refAffaire(o),
    position: positionCycle([o], t.etapes),
  }));
  return {
    type: e.type,
    id: e.soi.id,
    nom: e.soi.nom,
    position: positionCycle(e.affaires, t.etapes),
    chaine: {
      entreprise: maillon('entreprise', e.entreprises),
      contact: maillon('contact', e.contacts),
      opportunite: maillon(
        'affaire',
        e.affaires.map(refAffaire),
        tete ? refAffaire(tete) : undefined,
      ),
      activites: ouvertes.length,
    },
    liens: {
      entreprises: e.type === 'entreprise' ? [] : e.entreprises,
      contacts: e.type === 'contact' ? [] : e.contacts,
      opportunites: e.type === 'affaire' ? [] : parNom(affaires),
    },
    activites: ouvertes.map((x) => vueTache(base, x, e.maintenant)),
    reunions: t.rendezVous
      .filter((r) => e.rendezVous.has(r.id) && r.debut && r.statut === 'a_venir' && !r.refuse)
      .sort((a, b) => b.debut!.getTime() - a.debut!.getTime())
      .map((r) => ({
        id: r.id,
        titre: r.titre,
        debut: r.debut!.toISOString(),
        compteRendu: r.compteRendu !== null,
      })),
    historique: historiqueDe(
      t,
      [...e.activites].sort((a, b) => b.at.getTime() - a.at.getTime()),
    ),
    engagements: e.engagements,
    suivi: e.suivi,
  };
}

export async function ficheEntreprise(
  db: Db,
  id: string,
  maintenant: Date,
): Promise<FicheDetail | null> {
  const t = await charger(db);
  const e = t.entreprises.find((x) => x.id === id);
  if (!e) return null;
  const x = autour(t, e.id);
  const contacts = new Set(x.personnes.map((p) => p.id));
  const affaires = new Set(x.affaires.map((o) => o.id));
  const principaux = new Set(
    t.liens.filter((l) => l.entrepriseId === id && l.principal).map((l) => l.contactId),
  );
  const personnes = parNom(x.personnes.map(ref)).sort(
    (a, b) => Number(principaux.has(b.id)) - Number(principaux.has(a.id)),
  );
  const rendezVous = new Set([
    ...t.rdvEntreprises.filter((l) => l.entrepriseId === id).map((l) => l.rendezVousId),
    ...t.rdvContacts.filter((l) => contacts.has(l.contactId)).map((l) => l.rendezVousId),
    ...t.rdvAffaires.filter((l) => affaires.has(l.opportuniteId)).map((l) => l.rendezVousId),
  ]);
  const fiche = commune(t, {
    type: 'entreprise',
    soi: ref(e),
    entreprises: [ref(e)],
    contacts: personnes,
    affaires: x.affaires,
    taches: x.taches,
    activites: x.activites,
    rendezVous,
    engagements: await engagementsDe(db, { entrepriseId: id, contacts }, maintenant),
    maintenant,
    suivi: suiviVue(t, {
      type: 'entreprise',
      id,
      auRadar: radarEntreprise(id, rendezVousLies(t), indexer(t)),
    }),
  });
  return {
    ...fiche,
    type: 'entreprise',
    liens: { ...fiche.liens, contacts: parNom([...fiche.liens.contacts]) },
    entreprise: detailEntreprise(t, e, maintenant),
  };
}

export async function ficheContact(
  db: Db,
  id: string,
  maintenant: Date,
): Promise<FicheDetail | null> {
  const t = await charger(db);
  const c = t.contacts.find((x) => x.id === id);
  if (!c) return null;
  const a = annuaire(t);
  const fiche = commune(t, {
    type: 'contact',
    soi: ref(c),
    entreprises: entreprisesDuContact(t, a, c),
    contacts: [ref(c)],
    affaires: affairesDuContact(t, id),
    taches: t.taches.filter(concerne(t, 'contact', id)),
    activites: t.activites.filter(concerne(t, 'contact', id)),
    rendezVous: new Set(t.rdvContacts.filter((l) => l.contactId === id).map((l) => l.rendezVousId)),
    engagements: await engagementsDe(db, { contacts: new Set([id]) }, maintenant),
    maintenant,
    suivi: suiviVue(t, {
      type: 'contact',
      id,
      auRadar: radarContact(c, rendezVousLies(t), indexer(t)),
    }),
  });
  return {
    ...fiche,
    type: 'contact',
    contact: {
      ...ligneContact(t, a, c, maintenant),
      baseLegale: c.baseLegale,
      prochaineAction: c.prochaineAction,
      domaineRelation: c.domaineRelation,
      rythmeContactJours: c.rythmeContactJours,
    },
  };
}

export async function ficheOpportunite(
  db: Db,
  id: string,
  maintenant: Date,
): Promise<FicheDetail | null> {
  const t = await charger(db);
  const o = t.affaires.find((x) => x.id === id);
  if (!o) return null;
  const a = annuaire(t);
  const taches = t.taches.filter(concerne(t, 'affaire', id));
  const rendezVous = new Set(
    t.rdvAffaires.filter((l) => l.opportuniteId === id).map((l) => l.rendezVousId),
  );
  const fiche = commune(t, {
    type: 'affaire',
    soi: refAffaire(o),
    entreprises: entreprisesDeAffaire(t, a, o),
    contacts: contactsDeAffaire(t, a, o),
    affaires: [o],
    taches,
    activites: t.activites.filter(concerne(t, 'affaire', id)),
    rendezVous,
    engagements: await engagementsDe(
      db,
      { rendezVous, taches: new Set(taches.map((x) => x.id)) },
      maintenant,
    ),
    maintenant,
    suivi: suiviVue(t, {
      type: 'affaire',
      id,
      contact: contactsDeAffaire(t, a, o)[0]?.id ?? null,
      entreprise: entreprisesDeAffaire(t, a, o)[0]?.id ?? null,
      auRadar: radarAffaire(t, a, o, rendezVousLies(t)),
    }),
  });
  return {
    ...fiche,
    type: 'affaire',
    opportunite: {
      ...ligneOpportunite(t, a, o, maintenant),
      motif: o.motif,
      prochaineEtape: o.prochaineEtape,
    },
  };
}

// Everything at the Radar, counted once: a company or a person already shown through one of
// its opportunities is not counted again.
export function fichesAuRadar(t: Tables) {
  const a = annuaire(t);
  const rv = rendezVousLies(t);
  const ix = indexer(t);
  const affaires = t.affaires.filter((o) => radarAffaire(t, a, o, rv));
  const enAttente = new Set(affaires.map((o) => o.id));
  // Already shown through an opportunity waiting for its first meeting.
  const montree = (e: string) => ix.affairesE(e).some((o) => enAttente.has(o.id));
  const entreprises = t.entreprises.filter((e) => !montree(e.id) && radarEntreprise(e.id, rv, ix));
  const dites = new Set(entreprises.map((e) => e.id));
  const contacts = t.contacts.filter(
    (c) =>
      radarContact(c, rv, ix) &&
      ix.affairesC(c.id).length === 0 &&
      !ix.entreprisesDe(c.id).some((e) => dites.has(e) || montree(e)),
  );
  const etape = (type: TypeFiche, id: string): EtapeRadar =>
    etapeRadarDe(t.suivis.find((x) => x.cible === type && x.cibleId === id)?.etapeRadar ?? null);
  return {
    affaires: new Set(affaires.map((o) => o.id)),
    fiches: [
      ...affaires.map((o) => ({
        type: 'affaire' as const,
        id: o.id,
        etape: etape('affaire', o.id),
      })),
      ...entreprises.map((e) => ({
        type: 'entreprise' as const,
        id: e.id,
        etape: etape('entreprise', e.id),
      })),
      ...contacts.map((c) => ({
        type: 'contact' as const,
        id: c.id,
        etape: etape('contact', c.id),
      })),
    ],
  };
}

// Who brought and who manages an opportunity, the brought-by inherited when not set on it.
export function suiviAffaire(t: Tables, o: Opportunite, a: Annuaire = annuaire(t)): SuiviVue {
  return suiviVue(t, {
    type: 'affaire',
    id: o.id,
    contact: contactsDeAffaire(t, a, o)[0]?.id ?? null,
    entreprise: entreprisesDeAffaire(t, a, o)[0]?.id ?? null,
    auRadar: false,
  });
}
