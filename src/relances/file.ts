import { autour, type Tables } from '../crm/lectures.js';
import { jourParis, refroidissement } from '../crm/regles.js';
import type { ReglageRelances, Source } from './reglage.js';

export type Raison = {
  source: Source;
  // Names the present state: setting it aside hides nothing that happens afterwards.
  empreinte: string;
  tacheId: string | null;
  jours: number | null;
  texte: string;
};
export type Action = {
  cle: string;
  entrepriseId: string | null;
  contactId: string | null;
  opportuniteId: string | null;
  organisation: string;
  contact: { nom: string; email: string | null; telephone: string | null } | null;
  canal: 'email' | 'appel';
  source: Source;
  raisons: Raison[];
  taches: string[];
  dernierEchange: string | null;
};

type Rang = [number, number];
type Candidate = {
  raison: Raison;
  rang: Rang;
  entrepriseId: string | null;
  contactId: string | null;
  opportuniteId: string | null;
  appel: boolean;
  repli: string;
};

const PRIORITES = { haute: 0, moyenne: 1, basse: 2 } as const;
const numero = (jour: string) => Date.parse(`${jour}T00:00:00Z`) / 86_400_000;
const comparer = (a: Rang, b: Rang) => a[0] - b[0] || a[1] - b[1];

export function construireFile(
  t: Tables,
  o: {
    maintenant: Date;
    regles: ReglageRelances;
    ecartes: Set<string>;
    proprietaire: string | null;
  },
): Action[] {
  const aujourdhui = jourParis(o.maintenant);
  const depuis = (d: Date) => numero(aujourdhui) - numero(jourParis(d));
  const entreprises = new Map(t.entreprises.map((e) => [e.id, e]));
  const contacts = new Map(t.contacts.map((c) => [c.id, c]));
  const affaires = new Map(t.affaires.map((a) => [a.id, a]));
  const voisinages = new Map<string, ReturnType<typeof autour>>();
  const voisinage = (id: string) => {
    let v = voisinages.get(id);
    if (!v) voisinages.set(id, (v = autour(t, id)));
    return v;
  };
  const dernierPasse = (activites: Tables['activites']) =>
    activites
      .filter((a) => a.at <= o.maintenant)
      .reduce<Date | null>((d, a) => (!d || a.at > d ? a.at : d), null);

  const candidates: Candidate[] = [];

  for (const tache of t.taches) {
    if (tache.faitAt || !tache.echeance) continue;
    if (o.proprietaire && tache.proprietaire && tache.proprietaire !== o.proprietaire) continue;
    const jours = depuis(tache.echeance);
    if (jours < 0) continue;
    const contact = tache.contactId ? contacts.get(tache.contactId) : undefined;
    const affaire = tache.opportuniteId ? affaires.get(tache.opportuniteId) : undefined;
    const source: Source = jours > 0 ? 'retard' : 'jour';
    candidates.push({
      raison: {
        source,
        empreinte: `tache:${tache.id}`,
        tacheId: tache.id,
        jours,
        texte: tache.titre,
      },
      rang:
        source === 'jour'
          ? [1, tache.priorite ? PRIORITES[tache.priorite] : 3]
          : [jours > o.regles.retardAncienJours ? 4 : 0, -jours],
      entrepriseId: tache.entrepriseId ?? contact?.entrepriseId ?? affaire?.entrepriseId ?? null,
      contactId: tache.contactId,
      opportuniteId: tache.opportuniteId,
      appel: tache.canal === 'appel',
      repli: tache.titre,
    });
  }

  // Any open task, whoever owns it and whatever its date, means the record is followed.
  const ouvertes = (taches: Tables['taches']) => taches.some((x) => !x.faitAt);

  for (const e of t.entreprises) {
    const v = voisinage(e.id);
    const dernier = dernierPasse(v.activites);
    const froid = refroidissement({
      rythmeJours: e.rythmeContactJours,
      derniereActivite: dernier,
      creeLe: e.creeSourceLe,
      maintenant: o.maintenant,
    });
    if (!froid.refroidit || ouvertes(v.taches)) continue;
    candidates.push({
      raison: {
        source: 'froide',
        empreinte: `froide:${e.id}:${dernier ? jourParis(dernier) : 'aucun'}`,
        tacheId: null,
        jours: froid.jours,
        texte: `Sans échange depuis ${froid.jours} jours (rythme ${e.rythmeContactJours})`,
      },
      rang: [2, e.rythmeContactJours! - froid.jours!],
      entrepriseId: e.id,
      contactId: null,
      opportuniteId: null,
      appel: false,
      repli: e.nom,
    });
  }

  for (const a of t.affaires) {
    if (a.clos !== null || a.horsPipeline) continue;
    const jours = a.derniereActivite ? depuis(a.derniereActivite) : null;
    if (jours !== null && jours <= o.regles.inactiviteJours) continue;
    if (ouvertes(t.taches.filter((x) => x.opportuniteId === a.id))) continue;
    if (a.entrepriseId && ouvertes(voisinage(a.entrepriseId).taches)) continue;
    candidates.push({
      raison: {
        source: 'affaire',
        empreinte: `affaire:${a.id}:${a.derniereActivite ? jourParis(a.derniereActivite) : 'aucun'}`,
        tacheId: null,
        jours,
        texte:
          jours === null
            ? `Affaire « ${a.titre} » sans activité enregistrée`
            : `Affaire « ${a.titre} » sans activité depuis ${jours} jours`,
      },
      rang: [3, -(jours ?? 100_000)],
      entrepriseId: a.entrepriseId,
      contactId: a.contactId,
      opportuniteId: a.id,
      appel: false,
      repli: a.titre,
    });
  }

  const lignes = new Map<string, Candidate[]>();
  for (const c of candidates) {
    if (o.ecartes.has(c.raison.empreinte)) continue;
    const cle = c.entrepriseId
      ? `entreprise:${c.entrepriseId}`
      : c.contactId
        ? `contact:${c.contactId}`
        : c.raison.tacheId
          ? `tache:${c.raison.tacheId}`
          : `affaire:${c.opportuniteId}`;
    lignes.set(cle, [...(lignes.get(cle) ?? []), c]);
  }

  return [...lignes]
    .map(([cle, groupe]) => {
      groupe.sort((a, b) => comparer(a.rang, b.rang));
      const premiere = groupe[0]!;
      const premier = <T>(lire: (c: Candidate) => T | null) =>
        groupe.map(lire).find((x): x is T => x !== null) ?? null;
      const entrepriseId = premiere.entrepriseId;
      const societe = entrepriseId ? entreprises.get(entrepriseId) : undefined;
      const v = entrepriseId ? voisinage(entrepriseId) : null;
      const joignable = v?.personnes
        .filter((p) => p.email || p.telephone)
        .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))[0];
      const contactId = premier((c) => c.contactId) ?? joignable?.id ?? null;
      const contact = contactId ? contacts.get(contactId) : undefined;
      const dernier = dernierPasse(
        v?.activites ?? t.activites.filter((a) => contactId && a.contactId === contactId),
      );
      const taches = groupe.flatMap((c) => (c.raison.tacheId ? [c.raison.tacheId] : []));
      const appel =
        groupe.some((c) => c.appel) || (!taches.length && !contact?.email && !!contact?.telephone);
      const action: Action = {
        cle,
        entrepriseId,
        contactId,
        opportuniteId: premier((c) => c.opportuniteId),
        organisation: societe?.nom ?? contact?.nom ?? premiere.repli,
        contact: contact
          ? { nom: contact.nom, email: contact.email, telephone: contact.telephone }
          : null,
        canal: appel ? 'appel' : 'email',
        source: premiere.raison.source,
        raisons: groupe.map((c) => c.raison),
        taches,
        dernierEchange: dernier ? jourParis(dernier) : null,
      };
      return { action, rang: premiere.rang };
    })
    .sort(
      (a, b) =>
        comparer(a.rang, b.rang) ||
        a.action.organisation.localeCompare(b.action.organisation, 'fr'),
    )
    .map((x) => x.action);
}
