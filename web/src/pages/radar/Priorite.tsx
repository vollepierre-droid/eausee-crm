const MOTS = {
  haute: 'Priorité haute',
  moyenne: 'Priorité moyenne',
  basse: 'Priorité basse',
} as const;
const BARRES = { haute: 3, moyenne: 2, basse: 1 } as const;

// Three bars and a word; nothing at all when no priority is set.
export function Priorite({ valeur }: { valeur: 'haute' | 'moyenne' | 'basse' | null }) {
  if (!valeur) return null;
  return (
    <span className={`prio ${valeur}`}>
      <span aria-hidden="true" className="barres">
        {[1, 2, 3].map((n) => (
          <i key={n} className={n <= BARRES[valeur] ? 'plein' : undefined} />
        ))}
      </span>
      {MOTS[valeur]}
    </span>
  );
}
