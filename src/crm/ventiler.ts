import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { ErreurDemande, executer, type Contexte } from '../connecteurs/hubspot/write.js';
import { HubspotError, type HsObject } from '../connecteurs/hubspot/client.js';
import * as s from '../db/schema.js';
import { bornesDuJour } from '../planification/mode.js';
import { tempsLibre } from '../planification/placement.js';
import { instantParis, plusJours } from '../planification/temps.js';
import { ventiler, type Jour } from '../relances/ventilation.js';
import type { Environnement } from './conclure.js';
import { rendezVousEntre } from './journee.js';
import { jourParis } from './regles.js';
import { dernierLot, file } from './relances.js';

export type Ventilation = {
  simulation: boolean;
  apercu: boolean;
  repartition: Jour[];
  sansTache: string[];
  sansPlace: string[];
  // The tasks the preview would move: the confirmation sends them back.
  taches: string[];
  lot: string | null;
  deplacees: number;
  echecs: string[];
};
export type Annulation = {
  simulation: boolean;
  remises: number;
  ignorees: number;
  echecs: string[];
};

const cause = (e: unknown) => (e instanceof Error ? e.message : String(e));
// Sixty working days never span more than this many calendar days.
const PORTEE_JOURS = 100;

export async function ventilerFile(
  ctx: Contexte,
  e: Environnement,
  d: {
    cles: string[];
    apercu: boolean;
    taches?: string[] | undefined;
    repartition?: Jour[] | undefined;
  },
): Promise<Ventilation> {
  const { db } = ctx;
  const { actions, tables } = await file(db, e);
  // The queue order, whatever the order received.
  const choisies = actions.filter((a) => d.cles.includes(a.cle));
  const ids = choisies.flatMap((a) => a.taches);
  const perime = new ErreurDemande('La file a changé : refaites l’aperçu.', 409);
  if (d.cles.some((c) => !choisies.some((a) => a.cle === c))) throw perime;
  if (!d.apercu && ids.some((id) => !d.taches?.includes(id))) throw perime;

  const taches = new Map(tables.taches.map((t) => [t.id, t]));
  const duree = (t: (typeof tables.taches)[number]) => t.dureeMinutes ?? e.reglage.durees[t.canal];
  const deplacables = new Set(ids);
  const prevues = new Map<string, number>();
  for (const t of tables.taches) {
    if (t.faitAt || !t.echeance || deplacables.has(t.id)) continue;
    if (e.proprietaire && t.proprietaire && t.proprietaire !== e.proprietaire) continue;
    const jour = jourParis(t.echeance);
    prevues.set(jour, (prevues.get(jour) ?? 0) + duree(t));
  }
  const aujourdhui = jourParis(e.maintenant);
  const rdv = await rendezVousEntre(
    db,
    instantParis(aujourdhui, 0),
    instantParis(plusJours(aujourdhui, PORTEE_JOURS), 0),
  );
  const r = ventiler({
    actions: choisies
      .filter((a) => a.taches.length)
      .map((a) => ({
        cle: a.cle,
        minutes: a.taches.reduce((total, id) => total + duree(taches.get(id)!), 0),
      })),
    depuis: aujourdhui,
    parJour: e.regles.parJour,
    capacite: (jour) =>
      tempsLibre(jour, bornesDuJour(rdv, jour), e.reglage) - (prevues.get(jour) ?? 0),
  });
  const resultat: Ventilation = {
    simulation: !ctx.reel,
    apercu: d.apercu,
    ...r,
    sansTache: choisies.filter((a) => !a.taches.length).map((a) => a.cle),
    taches: ids,
    lot: null,
    deplacees: 0,
    echecs: [],
  };
  if (d.apercu) return resultat;
  // A meeting or a task read since the preview can shift the days: only what was shown is written.
  const jours = (liste: Jour[]) => JSON.stringify(liste.map((j) => [j.jour, j.cles]));
  if (jours(d.repartition ?? []) !== jours(r.repartition)) throw perime;
  if (!ctx.reel) return resultat;

  const lot = randomUUID();
  for (const { jour, cles } of r.repartition) {
    const nouvelle = instantParis(jour, e.reglage.heureReport);
    for (const cle of cles) {
      for (const id of choisies.find((a) => a.cle === cle)!.taches) {
        const tache = taches.get(id)!;
        try {
          await executer(ctx, { op: 'tache.planifier', id, echeance: nouvelle.toISOString() });
        } catch (error) {
          resultat.echecs.push(`${tache.titre} : ${cause(error)}`);
          continue;
        }
        // Recorded one by one: undoing covers exactly what was written.
        await db
          .insert(s.reports)
          .values({ lot, tacheId: id, action: cle, ancienne: tache.echeance!, nouvelle });
        resultat.deplacees += 1;
      }
    }
  }
  return { ...resultat, lot: resultat.deplacees ? lot : null };
}

// What HubSpot says now: the local copy can be a few minutes old.
async function intacte(ctx: Contexte, sourceId: string, nouvelle: Date): Promise<boolean> {
  try {
    const o = await ctx.client.request<HsObject>(
      'GET',
      `/crm/v3/objects/tasks/${sourceId}?properties=hs_timestamp,hs_task_status`,
    );
    return (
      o.properties.hs_task_status !== 'COMPLETED' &&
      Date.parse(o.properties.hs_timestamp ?? '') === nouvelle.getTime()
    );
  } catch (error) {
    if (error instanceof HubspotError && error.status === 404) return false;
    throw error;
  }
}

export async function annulerVentilation(ctx: Contexte, lot: string): Promise<Annulation> {
  const { db } = ctx;
  if ((await dernierLot(db))?.id !== lot) {
    throw new ErreurDemande('Seule la dernière ventilation peut être annulée, une fois.', 409);
  }
  const r: Annulation = { simulation: !ctx.reel, remises: 0, ignorees: 0, echecs: [] };
  if (!ctx.reel) return r;
  const lignes = await db.select().from(s.reports).where(eq(s.reports.lot, lot));
  for (const ligne of lignes.filter((l) => !l.annuleLe)) {
    const [tache] = await db.select().from(s.taches).where(eq(s.taches.id, ligne.tacheId));
    try {
      if (!tache?.sourceId || !(await intacte(ctx, tache.sourceId, ligne.nouvelle))) {
        r.ignorees += 1;
      } else {
        await executer(ctx, {
          op: 'tache.planifier',
          id: tache.id,
          echeance: ligne.ancienne.toISOString(),
        });
        r.remises += 1;
      }
    } catch (error) {
      r.echecs.push(`${tache?.titre ?? ligne.tacheId} : ${cause(error)}`);
      continue;
    }
    await db.update(s.reports).set({ annuleLe: new Date() }).where(eq(s.reports.id, ligne.id));
  }
  return r;
}
