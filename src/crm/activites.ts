import type { Db } from '../db/index.js';
import { jourParis } from './regles.js';
import { chargerTaches, vueTache, type TacheVue } from './taches.js';

export type Activites = { enRetard: TacheVue[]; duJour: TacheVue[]; aVenir: TacheVue[] };

// Open tasks by Paris day; those without a date come last.
export async function activites(db: Db, maintenant: Date): Promise<Activites> {
  const base = await chargerTaches(db);
  const jour = jourParis(maintenant);
  const ouvertes = base.taches
    .filter((t) => !t.faitAt)
    .sort((a, b) => (a.echeance?.getTime() ?? Infinity) - (b.echeance?.getTime() ?? Infinity))
    .map((t) => ({
      vue: vueTache(base, t, maintenant),
      jour: t.echeance ? jourParis(t.echeance) : '9999',
    }));
  const choisir = (garde: (j: string) => boolean) =>
    ouvertes.filter((x) => garde(x.jour)).map((x) => x.vue);
  return {
    enRetard: choisir((j) => j < jour),
    duJour: choisir((j) => j === jour),
    aVenir: choisir((j) => j > jour),
  };
}
