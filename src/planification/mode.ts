import type { Bloc } from './placement.js';
import type { Reglage } from './reglage.js';
import {
  instantParis,
  minutesParis,
  plusJours,
  prochainOuvre,
  type Minutes,
  type Plage,
} from './temps.js';

export type Mode =
  'avant' | 'fond' | 'bloc' | 'rdv' | 'fin' | 'libre' | 'pause' | 'bilan' | 'terminee';
export type Rdv = { id: string; titre: string; debut: Minutes; fin: Minutes };
export type Courant = { genre: 'rdv' | 'bloc' | 'plage'; id: string | null; fin: Minutes } | null;

const dans = (m: Minutes, p: Plage) => m >= p.debut && m < p.fin;

export function modeEcran(e: {
  maintenant: Minutes;
  rdv: Rdv[];
  blocs: Bloc[];
  reglage: Reglage;
}): { mode: Mode; courant: Courant } {
  const { maintenant: m, reglage } = e;
  const ouverture = reglage.plages[0]!.debut;
  const fermeture = Math.max(...reglage.plages.map((p) => p.fin));
  const plage = (mode: Mode, fin: Minutes) => ({
    mode,
    courant: { genre: 'plage' as const, id: null, fin },
  });

  const rdv = e.rdv.find((r) => dans(m, r));
  if (rdv) return { mode: 'rdv', courant: { genre: 'rdv', id: rdv.id, fin: rdv.fin } };
  const fini = e.rdv
    .filter((r) => m >= r.fin && m < r.fin + reglage.finDeRdv)
    .sort((a, b) => b.fin - a.fin)[0];
  if (fini) {
    return {
      mode: 'fin',
      courant: { genre: 'rdv', id: fini.id, fin: fini.fin + reglage.finDeRdv },
    };
  }
  if (m < ouverture) return plage('avant', ouverture);
  if (m >= fermeture) return { mode: 'terminee', courant: null };
  if (dans(m, reglage.bilan)) return plage('bilan', reglage.bilan.fin);
  if (dans(m, reglage.pause)) return plage('pause', reglage.pause.fin);
  const fond = reglage.protegees.find((p) => dans(m, p));
  if (fond) return plage('fond', fond.fin);
  const bloc = e.blocs.find((b) => dans(m, b));
  if (bloc) return { mode: 'bloc', courant: { genre: 'bloc', id: bloc.tacheId, fin: bloc.fin } };
  const suivants = [
    ...e.rdv.map((r) => r.debut),
    ...e.blocs.map((b) => b.debut),
    reglage.pause.debut,
    reglage.bilan.debut,
    fermeture,
  ].filter((d) => d > m);
  return plage('libre', Math.min(...suivants));
}

export const dateReport = (jour: string, reglage: Reglage) =>
  instantParis(prochainOuvre(jour), reglage.heureReport);

// Busy time of one day, from calendar events: whole-day, declined and « free » ones do not count.
export function bornesDuJour(
  rdv: { debut: Date; fin: Date; journeeEntiere: boolean; refuse: boolean; disponible: boolean }[],
  jour: string,
): Plage[] {
  const debut = instantParis(jour, 0);
  const fin = instantParis(plusJours(jour, 1), 0);
  return rdv
    .filter(
      (r) => !r.journeeEntiere && !r.refuse && !r.disponible && r.fin > debut && r.debut < fin,
    )
    .map((r) => ({
      debut: r.debut <= debut ? 0 : minutesParis(r.debut),
      fin: r.fin >= fin ? 1440 : minutesParis(r.fin),
    }))
    .sort((a, b) => a.debut - b.debut);
}
