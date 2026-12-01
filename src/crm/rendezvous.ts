import type { Db } from '../db/index.js';
import * as s from '../db/schema.js';
import { instantParis, plusJours } from '../planification/temps.js';
import { engagementsDe, type EngagementVue } from './engagements.js';
import type { Ref } from './fiches.js';
import { rendezVousEntre } from './journee.js';
import { jourParis } from './regles.js';
import { autour, charger, type Tables } from './lectures.js';
import type { Contexte } from './taches.js';

export type RendezVousLigne = {
  id: string;
  titre: string;
  debut: string;
  fin: string;
  lie: boolean;
  compteRendu: boolean;
};
export type RendezVousDetail = RendezVousLigne & {
  lieu: string | null;
  lienVisio: string | null;
  entreprises: Ref[];
  contacts: Ref[];
  opportunites: Ref[];
  dernierEchange: Contexte;
  engagements: EngagementVue[];
};
const FENETRE_JOURS = 30;

export async function liensRendezVous(db: Db) {
  const [contacts, entreprises, affaires] = await Promise.all([
    db.select().from(s.rdvContacts),
    db.select().from(s.rdvEntreprises),
    db.select().from(s.rdvAffaires),
  ]);
  return {
    contacts,
    entreprises,
    affaires,
    lies: new Set([...contacts, ...entreprises, ...affaires].map((l) => l.rendezVousId)),
  };
}

type Lu = Awaited<ReturnType<typeof rendezVousEntre>>[number];
const ligneRdv = (r: Lu, lies: Set<string>): RendezVousLigne => ({
  id: r.id,
  titre: r.titre,
  debut: r.debut.toISOString(),
  fin: r.fin.toISOString(),
  lie: lies.has(r.id),
  compteRendu: r.compteRendu !== null,
});

export async function listeRendezVous(db: Db, maintenant: Date): Promise<RendezVousLigne[]> {
  const jour = jourParis(maintenant);
  const [rdv, liens] = await Promise.all([
    rendezVousEntre(
      db,
      instantParis(plusJours(jour, -FENETRE_JOURS), 0),
      instantParis(plusJours(jour, FENETRE_JOURS + 1), 0),
    ),
    liensRendezVous(db),
  ]);
  return rdv.map((r) => ligneRdv(r, liens.lies));
}

// The latest past exchange around the linked companies and people, indirect links included.
function dernierAutour(
  t: Tables,
  e: { entreprises: string[]; contacts: string[] },
  maintenant: Date,
): Contexte {
  const directes = t.activites.filter(
    (x) =>
      (x.contactId !== null && e.contacts.includes(x.contactId)) ||
      (t.parFiche.get(x.id) ?? []).some(
        (r) => r.cible === 'contact' && e.contacts.includes(r.cibleId),
      ),
  );
  const [a] = [...e.entreprises.flatMap((id) => autour(t, id).activites), ...directes]
    .filter((x) => x.at <= maintenant && (x.resume || x.titre))
    .sort((x, y) => y.at.getTime() - x.at.getTime());
  return a ? { date: jourParis(a.at), texte: (a.resume ?? a.titre)! } : null;
}

export async function detailRendezVous(
  db: Db,
  id: string,
  maintenant: Date,
): Promise<RendezVousDetail | null> {
  // Any date: an old meeting reached from a record stays readable.
  const r = (await rendezVousEntre(db, new Date(0), new Date('9999-01-01T00:00:00Z'))).find(
    (x) => x.id === id,
  );
  if (!r) return null;
  const [liens, t] = await Promise.all([liensRendezVous(db), charger(db)]);
  const de = <T extends { rendezVousId: string }>(liste: T[]) =>
    liste.filter((l) => l.rendezVousId === id);
  const refs = (ids: string[], noms: Map<string, string>): Ref[] =>
    ids
      .filter((x) => noms.has(x))
      .map((x) => ({ id: x, nom: noms.get(x)! }))
      .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const entreprises = de(liens.entreprises).map((l) => l.entrepriseId);
  const contacts = de(liens.contacts).map((l) => l.contactId);
  const engagements = await engagementsDe(
    db,
    { entreprises: new Set(entreprises), contacts: new Set(contacts), rendezVous: new Set([id]) },
    maintenant,
  );
  return {
    ...ligneRdv(r, liens.lies),
    lieu: r.lieu,
    lienVisio: r.lienVisio,
    entreprises: refs(entreprises, new Map(t.entreprises.map((x) => [x.id, x.nom]))),
    contacts: refs(contacts, new Map(t.contacts.map((x) => [x.id, x.nom]))),
    opportunites: refs(
      de(liens.affaires).map((l) => l.opportuniteId),
      new Map(t.affaires.map((a) => [a.id, a.titre])),
    ),
    dernierEchange: dernierAutour(t, { entreprises, contacts }, maintenant),
    engagements: engagements.filter((e) => !e.fait),
  };
}
