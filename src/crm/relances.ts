import { desc, eq } from 'drizzle-orm';
import type { Db } from '../db/index.js';
import * as s from '../db/schema.js';
import { construireFile, type Action } from '../relances/file.js';
import type { ReglageRelances, Suite } from '../relances/reglage.js';
import { prenomDe, remplir, type Variables } from '../relances/textes.js';
import { charger, type Tables } from './lectures.js';

export type ActionPreparee = Action & {
  mail: { objet: string; corps: string };
  appel: { objectif: string; ouverture: string; questions: string[] };
  suites: ReglageRelances['suites'];
};
export type Relances = {
  actions: ActionPreparee[];
  reportsJours: number[];
  dernierLot: { id: string; deplacees: number } | null;
};
export type Options = {
  maintenant: Date;
  regles: ReglageRelances;
  proprietaire: string | null;
};

const JOUR_ECRIT = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

function preparer(a: Action, t: Tables, regles: ReglageRelances): ActionPreparee {
  const premiere = a.raisons[0]!;
  const affaire = t.affaires.find((x) => x.id === a.opportuniteId);
  const v: Variables = {
    prenom: prenomDe(a.contact?.nom ?? null),
    contact: a.contact?.nom ?? '',
    organisation: a.entrepriseId ? a.organisation : '',
    sujet: premiere.tacheId ? premiere.texte : (affaire?.titre ?? ''),
    dernierEchange: a.dernierEchange
      ? JOUR_ECRIT.format(new Date(`${a.dernierEchange}T00:00:00Z`))
      : '',
  };
  const mail = regles.mails[a.source];
  const appel = regles.appels[a.source];
  const suites = (liste: Suite[]) =>
    liste.map((x) => ({ ...x, titre: x.type ? remplir(x.titre, v) || x.libelle : '' }));
  return {
    ...a,
    mail: { objet: remplir(mail.objet, v), corps: remplir(mail.corps, v) },
    appel: {
      objectif: remplir(appel.objectif, v),
      ouverture: remplir(appel.ouverture, v),
      questions: appel.questions.map((q) => remplir(q, v)),
    },
    suites: {
      email: suites(regles.suites.email),
      joint: suites(regles.suites.joint),
      sansReponse: suites(regles.suites.sansReponse),
    },
  };
}

// The queue is never stored: it is computed again on each reading.
export async function file(db: Db, o: Options) {
  const [tables, ecartes] = await Promise.all([charger(db), db.select().from(s.ecarts)]);
  const actions = construireFile(tables, {
    ...o,
    ecartes: new Set(
      ecartes.filter((e) => !e.jusqua || e.jusqua > o.maintenant).map((e) => e.empreinte),
    ),
  });
  return { tables, actions };
}

// Only the latest batch can be undone, and only while it still holds moved tasks.
export async function dernierLot(db: Db): Promise<Relances['dernierLot']> {
  const [dernier] = await db
    .select({ lot: s.reports.lot })
    .from(s.reports)
    .orderBy(desc(s.reports.creeLe))
    .limit(1);
  if (!dernier) return null;
  const lignes = await db.select().from(s.reports).where(eq(s.reports.lot, dernier.lot));
  const deplacees = lignes.filter((l) => l.annuleLe === null).length;
  return deplacees ? { id: dernier.lot, deplacees } : null;
}

export async function relances(db: Db, o: Options): Promise<Relances> {
  const { tables, actions } = await file(db, o);
  return {
    actions: actions.map((a) => preparer(a, tables, o.regles)),
    reportsJours: o.regles.reportsJours,
    dernierLot: await dernierLot(db),
  };
}
