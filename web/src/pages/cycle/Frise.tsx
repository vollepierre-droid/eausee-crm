import type { Accueil } from '../../../../src/crm/accueil.js';
import { montant } from '../../format.js';

// The sales cycle at a glance, from the first open stage to the outcomes.
export function Frise({
  cases,
  issues,
  choisie,
  choisir,
}: {
  cases: Accueil['frise'];
  issues: Accueil['issues'];
  choisie: string | null;
  choisir(id: string): void;
}) {
  return (
    <div className="frise">
      <ol aria-label="Cycle de vente">
        {cases.map((c) => (
          <li key={c.id}>
            <button aria-pressed={choisie === c.id} onClick={() => choisir(c.id)}>
              <span className="surtitre">{c.label}</span>
              <strong>{c.nombre}</strong>
              <span className="sous">{montant(c.montant)}</span>
            </button>
          </li>
        ))}
      </ol>
      <dl className="frise-issues">
        <div>
          <dt className="surtitre">Gagnées</dt>
          <dd>{issues.gagnees}</dd>
        </div>
        <div>
          <dt className="surtitre">Perdues</dt>
          <dd>{issues.perdues}</dd>
        </div>
      </dl>
    </div>
  );
}
