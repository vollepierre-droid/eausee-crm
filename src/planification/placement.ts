import type { Reglage } from './reglage.js';
import { estOuvre, type Minutes, type Plage } from './temps.js';

export type Element = {
  id: string;
  titre: string;
  type: 'appel' | 'email' | 'tache';
  priorite: 'haute' | 'moyenne' | 'basse' | null;
  echeanceJour: string | null;
  dureeMinutes: number | null;
};
export type Bloc = { tacheId: string; debut: Minutes; fin: Minutes };

const RANG = { haute: 0, moyenne: 1, basse: 2 } as const;

// Overdue first, then priority, due day, identifier.
function comparer(jour: string) {
  return (a: Element, b: Element) => {
    const retard = (e: Element) => Number(!(e.echeanceJour !== null && e.echeanceJour < jour));
    const priorite = (e: Element) => (e.priorite ? RANG[e.priorite] : 3);
    const echeance = (e: Element) => e.echeanceJour ?? '9999-99-99';
    return (
      retard(a) - retard(b) ||
      priorite(a) - priorite(b) ||
      echeance(a).localeCompare(echeance(b)) ||
      a.id.localeCompare(b.id)
    );
  };
}

export function retirer(libres: Plage[], occupees: Plage[]): Plage[] {
  return occupees.reduce(
    (restes, o) =>
      restes.flatMap((l) =>
        o.fin <= l.debut || o.debut >= l.fin
          ? [l]
          : [
              { debut: l.debut, fin: o.debut },
              { debut: o.fin, fin: l.fin },
            ].filter((p) => p.fin > p.debut),
      ),
    libres,
  );
}

export function planifier(e: {
  jour: string;
  depuis: Minutes;
  rdv: Plage[];
  elements: Element[];
  reglage: Reglage;
  figes: Bloc[];
}): { blocs: Bloc[]; nonPlaces: Element[] } {
  const { reglage } = e;
  const deja = new Set(e.figes.map((b) => b.tacheId));
  const aPlacer = e.elements.filter((x) => !deja.has(x.id)).sort(comparer(e.jour));
  const libres = estOuvre(e.jour)
    ? // Copies: placing shortens these ranges, and the settings are shared by every computation.
      retirer(
        reglage.plages.map((p) => ({ ...p })),
        [
          { debut: 0, fin: e.depuis },
          ...reglage.protegees,
          reglage.pause,
          reglage.bilan,
          ...e.rdv.map((r) => ({ debut: r.debut, fin: r.fin + reglage.margeApresRdv })),
          ...e.figes,
        ],
      )
    : [];
  const blocs: Bloc[] = [...e.figes];
  const nonPlaces: Element[] = [];
  for (const element of aPlacer) {
    const duree = element.dureeMinutes ?? reglage.durees[element.type];
    const trou = libres.find((l) => l.fin - l.debut >= duree);
    if (!trou) {
      nonPlaces.push(element);
      continue;
    }
    blocs.push({ tacheId: element.id, debut: trou.debut, fin: trou.debut + duree });
    trou.debut += duree;
  }
  return { blocs: blocs.sort((a, b) => a.debut - b.debut), nonPlaces };
}
