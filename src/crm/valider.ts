import { and, eq, isNull } from 'drizzle-orm';
import { texteNote, type Formulaire } from '../captures/note.js';
import {
  ErreurDemande,
  executer,
  type CibleNote,
  type Contexte,
} from '../connecteurs/hubspot/write.js';
import * as s from '../db/schema.js';
import type { Reglage } from '../planification/reglage.js';
import { instantParis } from '../planification/temps.js';
import { CHANGEE, ouverte } from './captures.js';
import { jourParis } from './regles.js';

export type Validation = {
  simulation: boolean;
  traitee: boolean;
  noteEcrite: boolean;
  tachesCreees: number;
  echecs: string[];
  avertissements: string[];
};
// What earlier attempts wrote: the content tells whether the form moved since.
export type Ecrit = {
  note?: string;
  taches?: Record<string, { id: string | null; titre: string; contenu: string }>;
};

type Tache = { cle: string; titre: string; type: 'appel' | 'email' | 'tache'; jour: string };

const contenuDe = (t: Tache) => JSON.stringify([t.titre, t.type, t.jour]);
const cause = (e: unknown) => (e instanceof Error ? e.message : String(e));
// One validation at a time per text: a single process, so memory is enough.
const enCours = new Set<string>();

function verifier(f: Formulaire): void {
  if (f.engagements.some((x) => !x.texte.trim())) {
    throw new ErreurDemande('Un engagement est vide.');
  }
  if (new Set(f.engagements.map((x) => x.cle)).size !== f.engagements.length) {
    throw new ErreurDemande('Demande invalide.');
  }
  if (f.engagements.some((x) => x.tache && (x.sens !== 'nous' || !x.echeance))) {
    throw new ErreurDemande('Seul un de nos engagements datés peut créer une tâche.');
  }
  if (f.suite && !f.suite.titre.trim()) throw new ErreurDemande('La suite n’a pas de titre.');
}

const tachesDe = (f: Formulaire): Tache[] => [
  ...f.engagements
    .filter((x) => x.tache)
    .map((x) => ({
      cle: `engagement:${x.cle}`,
      titre: x.texte.trim(),
      type: 'tache' as const,
      jour: x.echeance!,
    })),
  ...(f.suite ? [{ cle: 'suite', ...f.suite, titre: f.suite.titre.trim() }] : []),
];

export async function valider(
  ctx: Contexte,
  e: { maintenant: Date; reglage: Reglage },
  id: string,
  d: { version: number; formulaire: Formulaire },
): Promise<Validation> {
  // Claimed before any await: a second call cannot slip in between.
  if (enCours.has(id)) throw new ErreurDemande('Validation déjà en cours.', 409);
  enCours.add(id);
  try {
    return await ecrire(ctx, e, id, d);
  } finally {
    enCours.delete(id);
  }
}

async function ecrire(
  ctx: Contexte,
  e: { maintenant: Date; reglage: Reglage },
  id: string,
  { version, formulaire: f }: { version: number; formulaire: Formulaire },
): Promise<Validation> {
  const { db } = ctx;
  const capture = await ouverte(db, id);
  if (capture.version !== version) throw new ErreurDemande(CHANGEE, 409);
  verifier(f);
  const ecrit = capture.ecrit as Ecrit;
  const dejaTaches = { ...(ecrit.taches ?? {}) };
  const taches = tachesDe(f);
  // A rebuilt form carries new keys: the same task already written is recognised by its content.
  const prevues = new Set(taches.map((t) => t.cle));
  for (const t of taches) {
    if (dejaTaches[t.cle]) continue;
    const ancienne = Object.entries(dejaTaches).find(
      ([cle, x]) => !prevues.has(cle) && x.contenu === contenuDe(t),
    );
    if (!ancienne) continue;
    dejaTaches[t.cle] = ancienne[1];
    delete dejaTaches[ancienne[0]];
  }
  const aujourdhui = jourParis(e.maintenant);
  if (taches.some((t) => !dejaTaches[t.cle] && t.jour < aujourdhui)) {
    throw new ErreurDemande('Une tâche ne peut pas être datée dans le passé.');
  }
  const cible: CibleNote | null = capture.entrepriseId
    ? { type: 'entreprise', id: capture.entrepriseId }
    : capture.contactId
      ? { type: 'contact', id: capture.contactId }
      : null;
  if (f.note && !cible) throw new ErreurDemande('Choisissez une fiche pour écrire la note.');
  if (!f.note && !taches.length && !f.engagements.length) {
    throw new ErreurDemande('Rien à enregistrer.');
  }
  const [rdv] = capture.rendezVousId
    ? await db.select().from(s.rendezVous).where(eq(s.rendezVous.id, capture.rendezVousId))
    : [];
  const titre = rdv?.titre || (capture.type === 'compte_rendu' ? 'Compte rendu' : 'Note');
  const texte = texteNote(f, { titre });
  await db.update(s.captures).set({ brouillon: f }).where(eq(s.captures.id, id));

  const resultat: Validation = {
    simulation: !ctx.reel,
    traitee: false,
    noteEcrite: ecrit.note !== undefined,
    tachesCreees: 0,
    echecs: [],
    avertissements: [],
  };
  if (!ctx.reel) return resultat;

  let note = ecrit.note;
  // Saved after each write, so that a second attempt repeats nothing.
  const retenir = () =>
    db
      .update(s.captures)
      .set({ ecrit: { ...(note === undefined ? {} : { note }), taches: dejaTaches } })
      .where(eq(s.captures.id, id));

  const contenuNote = JSON.stringify([cible, texte]);
  if (note !== undefined) {
    if (!f.note || note !== contenuNote) {
      resultat.avertissements.push('La note était déjà écrite : corrigez-la dans HubSpot.');
    }
  } else if (f.note) {
    try {
      await executer(ctx, { op: 'note.creer', cible: cible!, texte });
    } catch (error) {
      // Created but not attached: writing it again would only add a second one.
      if (cause(error).startsWith('Note créée')) {
        note = contenuNote;
        await retenir();
      }
      throw error;
    }
    note = contenuNote;
    resultat.noteEcrite = true;
    await retenir();
  }

  for (const t of taches) {
    const contenu = contenuDe(t);
    const deja = dejaTaches[t.cle];
    if (deja) {
      if (deja.contenu !== contenu) {
        resultat.avertissements.push(
          `La tâche « ${deja.titre} » était déjà écrite : corrigez-la dans HubSpot.`,
        );
      }
      continue;
    }
    try {
      const r = await executer(ctx, {
        op: 'tache.creer',
        titre: t.titre,
        type: t.type,
        echeance: instantParis(t.jour, e.reglage.heureReport).toISOString(),
        entrepriseId: capture.entrepriseId ?? undefined,
        contactId: capture.contactId ?? undefined,
      });
      if (r.simulation) continue;
      dejaTaches[t.cle] = { id: r.id, titre: t.titre, contenu };
      resultat.tachesCreees += 1;
      await retenir();
    } catch (error) {
      if (cause(error).startsWith('Tâche créée')) {
        dejaTaches[t.cle] = { id: null, titre: t.titre, contenu };
        await retenir();
      }
      resultat.echecs.push(`${t.titre} : ${cause(error)}`);
    }
  }
  for (const [cle, t] of Object.entries(dejaTaches)) {
    if (!prevues.has(cle)) {
      resultat.avertissements.push(
        `La tâche « ${t.titre} » était déjà écrite : supprimez-la dans HubSpot si besoin.`,
      );
    }
  }
  if (resultat.echecs.length) return resultat;

  await db.transaction(async (tx) => {
    const closes = await tx
      .update(s.captures)
      .set({ traiteeLe: e.maintenant })
      .where(and(eq(s.captures.id, id), isNull(s.captures.traiteeLe)))
      .returning({ id: s.captures.id });
    if (!closes.length) return;
    if (f.engagements.length) {
      await tx.insert(s.engagements).values(
        f.engagements.map((x) => ({
          sens: x.sens,
          texte: x.texte.trim(),
          echeance: x.echeance,
          entrepriseId: capture.entrepriseId,
          contactId: capture.contactId,
          rendezVousId: capture.rendezVousId,
          captureId: id,
          tacheId: dejaTaches[`engagement:${x.cle}`]?.id ?? null,
        })),
      );
    }
    if (rdv) {
      await tx
        .update(s.rendezVous)
        .set({ compteRendu: texte, compteRenduAt: e.maintenant })
        .where(eq(s.rendezVous.id, rdv.id));
    }
  });
  return { ...resultat, traitee: true };
}
