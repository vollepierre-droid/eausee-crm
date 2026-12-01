import { eq, inArray, isNotNull } from 'drizzle-orm';
import * as s from '../db/schema.js';
import {
  ErreurDemande,
  executer,
  type CibleNote,
  type Contexte,
} from '../connecteurs/hubspot/write.js';
import type { Reglage } from '../planification/reglage.js';
import { dateDans } from '../planification/temps.js';
import { jourParis } from './regles.js';
import { file, relances, type ActionPreparee, type Options } from './relances.js';
import type { Db } from '../db/index.js';
import type { Action } from '../relances/file.js';

const CHANGEE = 'Cette action a changé : rechargez la file.';
const NOTE_APPEL = 'Appel : échange fait';

export type Demande = { cle: string; taches: string[] };
export type Reponses = { echecs: string[]; restantes: string[] };
export type Conclusion = Reponses & {
  simulation: boolean;
  terminees: number;
  suiteCreee: boolean;
  noteCreee: boolean;
};
export type Report = Reponses & { simulation: boolean; deplacees: number; creee: boolean };
export type Environnement = Options & { reglage: Reglage };

// The line as it is now: nothing is written on a task the pilot did not see in it.
async function exiger(db: Db, e: Options, d: Demande): Promise<ActionPreparee> {
  const action = (await relances(db, e)).actions.find((a) => a.cle === d.cle);
  if (!action || d.taches.some((id) => !action.taches.includes(id))) {
    throw new ErreurDemande(CHANGEE, 409);
  }
  return action;
}

// A second attempt after a partial failure finds the follow-up already planned: same record,
// same channel, same moment.
async function creerTache(
  ctx: Contexte,
  a: ActionPreparee,
  t: { titre: string; type: 'appel' | 'email'; echeance: Date },
): Promise<boolean> {
  const memeFiche = (x: typeof s.taches.$inferSelect) =>
    a.entrepriseId
      ? x.entrepriseId === a.entrepriseId
      : a.contactId
        ? x.contactId === a.contactId
        : a.opportuniteId
          ? x.opportuniteId === a.opportuniteId
          : x.titre === t.titre;
  const deja = (await ctx.db.select().from(s.taches)).some(
    (x) =>
      !x.faitAt &&
      x.canal === t.type &&
      x.echeance?.getTime() === t.echeance.getTime() &&
      memeFiche(x),
  );
  if (deja) return false;
  await executer(ctx, {
    op: 'tache.creer',
    titre: t.titre,
    type: t.type,
    echeance: t.echeance.toISOString(),
    entrepriseId: a.entrepriseId ?? undefined,
    contactId: a.contactId ?? undefined,
    opportuniteId: a.opportuniteId ?? undefined,
  });
  return true;
}

async function noterAppel(ctx: Contexte, a: ActionPreparee): Promise<boolean> {
  const cible: CibleNote | null = a.entrepriseId
    ? { type: 'entreprise', id: a.entrepriseId }
    : a.contactId
      ? { type: 'contact', id: a.contactId }
      : a.opportuniteId
        ? { type: 'affaire', id: a.opportuniteId }
        : null;
  if (!cible) return false;
  const colonne = {
    entreprise: 'entrepriseId',
    contact: 'contactId',
    affaire: 'opportuniteId',
  } as const;
  const aujourdhui = jourParis(new Date());
  const deja = (
    await ctx.db.select().from(s.activites).where(eq(s.activites.resume, NOTE_APPEL))
  ).some((x) => x[colonne[cible.type]] === cible.id && jourParis(x.at) === aujourdhui);
  if (deja) return false;
  await executer(ctx, { op: 'note.creer', cible, texte: NOTE_APPEL });
  return true;
}

// One write after the other: what failed is named, and stays to be done.
async function chacune(
  db: Db,
  ids: string[],
  ecrire: (id: string) => Promise<unknown>,
): Promise<Reponses> {
  const titres = new Map(
    ids.length
      ? (await db.select().from(s.taches).where(inArray(s.taches.id, ids))).map((t) => [
          t.id,
          t.titre,
        ])
      : [],
  );
  const r: Reponses = { echecs: [], restantes: [] };
  for (const id of ids) {
    try {
      await ecrire(id);
    } catch (error) {
      const cause = error instanceof Error ? error.message : String(error);
      r.echecs.push(`${titres.get(id) ?? id} : ${cause}`);
      r.restantes.push(id);
    }
  }
  return r;
}

const JOUR_MS = 86_400_000;

// A handled line stays away for one more contact rhythm, or inactivity delay: with no exchange
// recorded in between, it comes back.
async function marquerTraitee(
  db: Db,
  e: Options,
  actions: (ActionPreparee | Action | undefined)[],
  rythmeJours: number | null,
): Promise<void> {
  for (const r of actions.flatMap((a) => a?.raisons ?? [])) {
    if (r.tacheId) continue;
    const jours = r.source === 'froide' && rythmeJours ? rythmeJours : e.regles.inactiviteJours;
    const jusqua = new Date(e.maintenant.getTime() + jours * JOUR_MS);
    await db
      .insert(s.ecarts)
      .values({ empreinte: r.empreinte, jusqua })
      .onConflictDoUpdate({
        target: s.ecarts.empreinte,
        set: { jusqua },
        // A line the pilot set aside for good stays so.
        setWhere: isNotNull(s.ecarts.jusqua),
      });
  }
}

export async function conclure(
  ctx: Contexte,
  e: Environnement,
  d: Demande & {
    canal: 'email' | 'appel';
    resultat?: 'joint' | 'sans_reponse' | 'message' | undefined;
    suite: number;
  },
): Promise<Conclusion> {
  const action = await exiger(ctx.db, e, d);
  if (action.taches.length && !d.taches.length) throw new ErreurDemande(CHANGEE, 409);
  if (d.canal === 'appel' && !d.resultat) {
    throw new ErreurDemande('Indiquez le résultat de l’appel.');
  }
  const jeu = d.canal === 'email' ? 'email' : d.resultat === 'joint' ? 'joint' : 'sansReponse';
  const suite = action.suites[jeu][d.suite];
  if (!suite) throw new ErreurDemande('Suite inconnue.');
  const rien = { echecs: [], terminees: 0, suiteCreee: false, noteCreee: false };
  if (!ctx.reel) return { ...rien, simulation: true, restantes: d.taches };

  // The follow-up first: a failure after it loses nothing.
  const suiteCreee = suite.type
    ? await creerTache(ctx, action, {
        titre: suite.titre,
        type: suite.type,
        echeance: dateDans(jourParis(e.maintenant), suite.jours, e.reglage),
      })
    : false;
  const noteCreee = jeu === 'joint' ? await noterAppel(ctx, action) : false;
  const r = await chacune(ctx.db, d.taches, (id) => executer(ctx, { op: 'tache.terminer', id }));
  if (!r.echecs.length) {
    // Without this the record, now free of tasks, would come straight back as cooling.
    const apres = await file(ctx.db, e);
    const societe = apres.tables.entreprises.find((x) => x.id === action.entrepriseId);
    await marquerTraitee(
      ctx.db,
      e,
      [action, apres.actions.find((a) => a.cle === d.cle)],
      societe?.rythmeContactJours ?? null,
    );
  }
  return {
    ...r,
    simulation: false,
    terminees: d.taches.length - r.restantes.length,
    suiteCreee,
    noteCreee,
  };
}

export async function reporter(
  ctx: Contexte,
  e: Environnement,
  d: Demande & { jours: number },
): Promise<Report> {
  const action = await exiger(ctx.db, e, d);
  if (action.taches.length && !d.taches.length) {
    throw new ErreurDemande('Aucune tâche à reporter.');
  }
  const echeance = dateDans(jourParis(e.maintenant), d.jours, e.reglage);
  const rien = { echecs: [], deplacees: 0, creee: false };
  if (!ctx.reel) return { ...rien, simulation: true, restantes: d.taches };
  if (!action.taches.length) {
    // Nothing to move: postponing such a line plans the task it lacks.
    const modele = [...action.suites.email, ...action.suites.sansReponse].find(
      (x) => x.type === action.canal,
    );
    const creee = await creerTache(ctx, action, {
      titre: modele?.titre ?? `Relancer · ${action.organisation}`,
      type: action.canal,
      echeance,
    });
    return { ...rien, simulation: false, creee, restantes: [] };
  }
  const r = await chacune(ctx.db, d.taches, (id) =>
    executer(ctx, { op: 'tache.planifier', id, echeance: echeance.toISOString() }),
  );
  return {
    ...r,
    simulation: false,
    deplacees: d.taches.length - r.restantes.length,
    creee: false,
  };
}

// Kept in the application only: HubSpot does not change.
export async function ecarter(
  db: Db,
  e: Options,
  d: { cle: string; empreintes: string[] },
): Promise<{ ecartees: number }> {
  const action = (await file(db, e)).actions.find((a) => a.cle === d.cle);
  const connues = new Set(action?.raisons.map((r) => r.empreinte));
  if (!action || d.empreintes.some((x) => !connues.has(x))) {
    throw new ErreurDemande(CHANGEE, 409);
  }
  await db
    .insert(s.ecarts)
    .values(d.empreintes.map((empreinte) => ({ empreinte })))
    .onConflictDoUpdate({ target: s.ecarts.empreinte, set: { jusqua: null } });
  return { ecartees: d.empreintes.length };
}
