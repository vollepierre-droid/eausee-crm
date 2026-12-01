export type Cible = {
  type: 'entreprise' | 'affaire';
  id: string;
  nom: string;
  entrepriseId: string | null;
  // Set by hand on the record; absent when none.
  priorite?: 'haute' | 'moyenne' | 'basse' | null;
};
export type Priorite = {
  motif: 'retard' | 'jour' | 'sans_activite' | 'refroidit';
  cible: Cible;
  texte: string;
  date: string | null;
};
type Datee = { cible: Cible; texte: string; date: string };

const RANG = { haute: 0, moyenne: 1, basse: 2 } as const;
const rang = (c: Cible) => (c.priorite ? RANG[c.priorite] : 3);
const parPriorite = <T extends { cible: Cible }>(a: T, b: T) => rang(a.cible) - rang(b.cible);

// Ranked by urgency, then by priority within each kind, one line per company (or per record
// without a company).
export function priorites(
  e: {
    retards: Datee[];
    duJour: Datee[];
    sansActivite: { cible: Cible; montant: number | null }[];
    refroidissent: { cible: Cible; jours: number }[];
  },
  max = 5,
): Priorite[] {
  const lignes: Priorite[] = [
    ...[...e.retards]
      .sort((a, b) => parPriorite(a, b) || a.date.localeCompare(b.date))
      .map((x) => ({ motif: 'retard' as const, ...x })),
    ...[...e.duJour].sort(parPriorite).map((x) => ({ motif: 'jour' as const, ...x })),
    ...[...e.sansActivite]
      .sort((a, b) => parPriorite(a, b) || (b.montant ?? -1) - (a.montant ?? -1))
      .map((x) => ({
        motif: 'sans_activite' as const,
        cible: x.cible,
        texte: 'Aucune activité prévue',
        date: null,
      })),
    ...[...e.refroidissent]
      .sort((a, b) => parPriorite(a, b) || b.jours - a.jours)
      .map((x) => ({
        motif: 'refroidit' as const,
        cible: x.cible,
        texte: `Sans échange depuis ${x.jours} jours`,
        date: null,
      })),
  ];
  const vues = new Set<string>();
  return lignes
    .filter(({ cible }) => {
      const cle = cible.entrepriseId ?? `${cible.type}:${cible.id}`;
      if (vues.has(cle)) return false;
      vues.add(cle);
      return true;
    })
    .slice(0, max);
}
