import { eq } from 'drizzle-orm';
import { ErreurDemande, executer, type Contexte } from '../connecteurs/hubspot/write.js';
import type { Db } from '../db/index.js';
import * as s from '../db/schema.js';
import { jourParis } from './regles.js';

export type EngagementVue = {
  id: string;
  sens: 'nous' | 'eux';
  texte: string;
  echeance: string | null;
  fait: boolean;
  enRetard: boolean;
  // A task is still open behind it: ticking writes to HubSpot.
  tache: boolean;
};

export async function engagementsDe(
  db: Db,
  e: {
    entrepriseId?: string;
    entreprises?: Set<string>;
    contacts?: Set<string>;
    rendezVous?: Set<string>;
    taches?: Set<string>;
  },
  maintenant: Date,
): Promise<EngagementVue[]> {
  const [tous, taches] = await Promise.all([
    db.select().from(s.engagements),
    db.select({ id: s.taches.id, faitAt: s.taches.faitAt }).from(s.taches),
  ]);
  const faites = new Map(taches.map((t) => [t.id, t.faitAt !== null]));
  const aujourdhui = jourParis(maintenant);
  return tous
    .filter(
      (x) =>
        (e.entrepriseId !== undefined && x.entrepriseId === e.entrepriseId) ||
        e.entreprises?.has(x.entrepriseId ?? '') ||
        e.contacts?.has(x.contactId ?? '') ||
        e.rendezVous?.has(x.rendezVousId ?? '') ||
        e.taches?.has(x.tacheId ?? ''),
    )
    .map((x) => {
      const fait = x.faitAt !== null || faites.get(x.tacheId ?? '') === true;
      return {
        id: x.id,
        sens: x.sens,
        texte: x.texte,
        echeance: x.echeance,
        fait,
        enRetard: !fait && x.echeance !== null && x.echeance < aujourdhui,
        tache: !fait && faites.has(x.tacheId ?? ''),
      };
    })
    .sort(
      (a, b) =>
        Number(a.fait) - Number(b.fait) ||
        (a.echeance ?? '9999').localeCompare(b.echeance ?? '9999') ||
        a.texte.localeCompare(b.texte, 'fr'),
    );
}

export async function cocherEngagement(
  db: Db,
  contexte: () => Promise<Contexte>,
  id: string,
  e: { fait: boolean; maintenant: Date },
): Promise<{ simulation: boolean }> {
  const [x] = await db.select().from(s.engagements).where(eq(s.engagements.id, id));
  if (!x) throw new ErreurDemande('Engagement inconnu.', 404);
  const [tache] = x.tacheId
    ? await db.select().from(s.taches).where(eq(s.taches.id, x.tacheId))
    : [];
  if (!e.fait && tache?.faitAt) {
    throw new ErreurDemande('La tâche liée est terminée : rouvrez-la dans HubSpot.');
  }
  if (e.fait && tache && !tache.faitAt) {
    const r = await executer(await contexte(), { op: 'tache.terminer', id: tache.id });
    if (r.simulation) return { simulation: true };
  }
  await db
    .update(s.engagements)
    .set({ faitAt: e.fait ? e.maintenant : null })
    .where(eq(s.engagements.id, id));
  return { simulation: false };
}
