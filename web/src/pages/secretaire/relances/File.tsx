import type { ActionPreparee } from '../../../../../src/crm/relances.js';
import type { Source } from '../../../../../src/relances/reglage.js';

export type Filtre = Source | null;
export type Nombre = 5 | 10 | 'tout';

export const ORIGINES: Record<Source, string> = {
  retard: 'En retard',
  jour: 'Relance du jour',
  froide: 'Relation qui refroidit',
  affaire: 'Opportunité sans activité',
};

export function File({
  toutes,
  visibles,
  attente,
  filtre,
  filtrer,
  nombre,
  limiter,
  bloque,
  traiter,
}: {
  toutes: ActionPreparee[];
  visibles: ActionPreparee[];
  attente: number;
  filtre: Filtre;
  filtrer: (f: Filtre) => void;
  nombre: Nombre;
  limiter: (n: Nombre) => void;
  bloque: boolean;
  traiter: (a: ActionPreparee) => void;
}) {
  const pastille = (f: Filtre, libelle: string) => (
    <button key={libelle} aria-pressed={filtre === f} onClick={() => filtrer(f)}>
      {libelle} ({toutes.filter((a) => !f || a.source === f).length})
    </button>
  );
  return (
    <>
      <div className="ligne">
        {pastille(null, 'Toutes')}
        {(Object.keys(ORIGINES) as Source[]).map((s) => pastille(s, ORIGINES[s]))}
      </div>
      <div className="ligne">
        <span className="sous">Afficher</span>
        {([5, 10, 'tout'] as const).map((n) => (
          <button key={n} aria-pressed={nombre === n} onClick={() => limiter(n)}>
            {n === 'tout' ? 'Tout' : n}
          </button>
        ))}
      </div>
      <ol className="sec-file">
        {visibles.map((a) => (
          <li key={a.cle}>
            <button
              aria-label={`Traiter ${a.organisation}`}
              disabled={bloque}
              onClick={() => traiter(a)}
            >
              <span className="badge">{a.canal === 'appel' ? 'Appel' : 'Mail'}</span>
              <span>
                <strong>{a.organisation}</strong>
                <span className="sous">
                  {[a.contact?.nom, a.raisons[0]!.texte].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className={`badge${a.source === 'retard' ? ' alerte' : ''}`}>
                {ORIGINES[a.source]}
              </span>
            </button>
          </li>
        ))}
      </ol>
      {!visibles.length && <p>Rien d’autre à proposer pour l’instant.</p>}
      {attente > 0 && <p className="sous">+ {attente} autre(s) en attente.</p>}
    </>
  );
}
