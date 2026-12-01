export type Affaire = {
  id: string;
  etape: string;
  clos: 'gagne' | 'perdu' | null;
  horsPipeline: boolean;
  montant: number | null;
};
export type Etape = {
  id: string;
  label: string;
  ordre: number;
  clos: boolean;
  probabilite: number;
};
export type Position =
  | { genre: 'etape'; etapeId: string; label: string }
  | { genre: 'gagnee' }
  | { genre: 'perdue' }
  | { genre: 'aucune' };

const ouvertes = <T extends Affaire>(affaires: T[]) =>
  affaires.filter((a) => a.clos === null && !a.horsPipeline);
const etapesOuvertes = (etapes: Etape[]) =>
  new Map(etapes.filter((e) => !e.clos).map((e) => [e.id, e]));

// The most advanced open deal: latest known stage, then largest amount.
export function principale<T extends Affaire>(affaires: T[], etapes: Etape[]): T | null {
  const connues = etapesOuvertes(etapes);
  const rang = (a: T) => connues.get(a.etape)?.ordre ?? -Infinity;
  const [tete] = ouvertes(affaires).sort(
    (a, b) => rang(b) - rang(a) || (b.montant ?? -1) - (a.montant ?? -1),
  );
  return tete ?? null;
}

export function positionCycle(affaires: Affaire[], etapes: Etape[]): Position {
  const tete = principale(affaires, etapes);
  if (tete) {
    const label = etapesOuvertes(etapes).get(tete.etape)?.label ?? 'Autres';
    return { genre: 'etape', etapeId: tete.etape, label };
  }
  const suivies = affaires.filter((a) => !a.horsPipeline);
  if (suivies.some((a) => a.clos === 'gagne')) return { genre: 'gagnee' };
  if (suivies.some((a) => a.clos === 'perdu')) return { genre: 'perdue' };
  return { genre: 'aucune' };
}

// Stage probabilities are percentages.
export function totaux(affaires: Affaire[], etapes: Etape[]) {
  const connues = etapesOuvertes(etapes);
  const liste = ouvertes(affaires);
  return {
    nombre: liste.length,
    montant: liste.reduce((t, a) => t + (a.montant ?? 0), 0),
    pondere: Math.round(
      liste.reduce(
        (t, a) => t + ((a.montant ?? 0) * (connues.get(a.etape)?.probabilite ?? 0)) / 100,
        0,
      ),
    ),
  };
}
