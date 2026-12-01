import type { Position } from '../../../../src/crm/cycle.js';
import type * as s from '../../../../src/db/schema.js';

export type EtapeLue = typeof s.etapes.$inferSelect;
const ISSUES = { gagnee: 'Gagnée', perdue: 'Perdue' } as const;

// Where the record stands; clickable only where a stage can be written.
export function FriseFiche({
  etapes,
  position,
  horsPipeline,
  changer,
}: {
  etapes: EtapeLue[];
  position: Position;
  horsPipeline: boolean;
  changer?: ((etape: string) => void) | undefined;
}) {
  const courante = position.genre === 'etape' ? position.etapeId : null;
  const hors = horsPipeline
    ? 'Hors du pipeline'
    : position.genre === 'gagnee' || position.genre === 'perdue'
      ? ISSUES[position.genre]
      : position.genre === 'etape' && position.label === 'Autres'
        ? 'Autres'
        : null;
  return (
    <div className="frise-fiche">
      <ol aria-label="Étapes">
        {etapes
          .filter((e) => !e.clos)
          .map((e) => (
            <li key={e.id}>
              {changer && !horsPipeline ? (
                <button
                  aria-current={e.id === courante ? 'step' : undefined}
                  onClick={() => changer(e.id)}
                >
                  {e.label}
                </button>
              ) : (
                <span aria-current={e.id === courante ? 'step' : undefined}>{e.label}</span>
              )}
            </li>
          ))}
      </ol>
      {hors && <span className="badge">{hors}</span>}
    </div>
  );
}
