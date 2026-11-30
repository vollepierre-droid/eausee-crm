const JOUR = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' });

// Calendar day in Paris, as YYYY-MM-DD.
export const jourParis = (d: Date) => JOUR.format(d);
const rang = (d: Date) => Date.parse(`${jourParis(d)}T00:00:00Z`) / 86_400_000;

export const estClient = (affaires: { clos: 'gagne' | 'perdu' | null }[]) =>
  affaires.some((a) => a.clos === 'gagne');

export function refroidissement(e: {
  rythmeJours: number | null;
  derniereActivite: Date | null;
  creeLe: Date | null;
  maintenant: Date;
}): { refroidit: boolean; jours: number | null } {
  const reference = e.derniereActivite ?? e.creeLe;
  const jours = reference ? rang(e.maintenant) - rang(reference) : null;
  return {
    refroidit: jours !== null && e.rythmeJours !== null && jours > e.rythmeJours,
    jours,
  };
}

export function prochaineAction(e: {
  texte: string | null;
  taches: { titre: string; echeance: Date | null; faitAt: Date | null }[];
}): { texte: string | null; date: string | null } {
  const proche = e.taches
    .filter((t) => !t.faitAt)
    .sort((a, b) => (a.echeance?.getTime() ?? Infinity) - (b.echeance?.getTime() ?? Infinity))[0];
  return {
    texte: e.texte ?? proche?.titre ?? null,
    date: proche?.echeance ? jourParis(proche.echeance) : null,
  };
}
