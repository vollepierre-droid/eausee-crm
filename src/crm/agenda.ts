import { eq } from 'drizzle-orm';
import type { Db } from '../db/index.js';
import * as s from '../db/schema.js';
import { instantParis, plusJours } from '../planification/temps.js';
import { rendezVousEntre } from './journee.js';
import { jourParis } from './regles.js';
import { liensRendezVous } from './rendezvous.js';
import { chargerTaches, vueTache, type TacheVue } from './taches.js';

export type Semaine = {
  rdv: {
    id: string;
    titre: string;
    debut: string;
    fin: string;
    journeeEntiere: boolean;
    lieu: string | null;
    // Linked to a company, a contact or an opportunity: it opens.
    lie: boolean;
  }[];
  taches: TacheVue[];
  enRetard: TacheVue[];
  blocs: { tacheId: string; titre: string; debut: string; fin: string }[];
};

export async function semaine(
  db: Db,
  e: { du: string; au: string; maintenant: Date },
): Promise<Semaine> {
  const base = await chargerTaches(db);
  const aujourdhui = jourParis(e.maintenant);
  const rdv = await rendezVousEntre(db, instantParis(e.du, 0), instantParis(plusJours(e.au, 1), 0));
  const { lies } = await liensRendezVous(db);
  const datees = base.taches
    .filter((t) => t.echeance)
    .sort((a, b) => a.echeance!.getTime() - b.echeance!.getTime());
  const enRetard = datees.filter((t) => !t.faitAt && jourParis(t.echeance!) < aujourdhui);
  const retards = new Set(enRetard.map((t) => t.id));
  const dansLaPeriode = datees.filter((t) => {
    const j = jourParis(t.echeance!);
    return j >= e.du && j <= e.au && !retards.has(t.id);
  });
  const blocs = await db.select().from(s.blocsPlan).where(eq(s.blocsPlan.jour, aujourdhui));
  const titres = new Map(base.taches.map((t) => [t.id, t.titre]));
  return {
    rdv: rdv.map((r) => ({
      id: r.id,
      titre: r.titre,
      debut: r.debut.toISOString(),
      fin: r.fin.toISOString(),
      journeeEntiere: r.journeeEntiere,
      lieu: r.lieu,
      lie: lies.has(r.id),
    })),
    taches: dansLaPeriode.map((t) => vueTache(base, t, e.maintenant)),
    enRetard: enRetard.map((t) => vueTache(base, t, e.maintenant)),
    blocs:
      aujourdhui >= e.du && aujourdhui <= e.au
        ? blocs.map((b) => ({
            tacheId: b.tacheId,
            titre: titres.get(b.tacheId) ?? '',
            debut: instantParis(aujourdhui, b.debut).toISOString(),
            fin: instantParis(aujourdhui, b.fin).toISOString(),
          }))
        : [],
  };
}
