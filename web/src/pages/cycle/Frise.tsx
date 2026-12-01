import type { Accueil } from '../../../../src/crm/accueil.js';
import { montant } from '../../format.js';

// The sales cycle at a glance, from the first open stage to the outcomes.
export function Frise({
  radar,
  cases,
  issues,
  choisie,
  choisir,
}: {
  radar: Accueil['radar'];
  cases: Accueil['frise'];
  issues: Accueil['issues'];
  choisie: string | null;
  choisir(id: string): void;
}) {
  const nombre = cases.reduce((n, c) => n + c.nombre, 0);
  const somme = cases.reduce((n, c) => n + c.montant, 0);
  return (
    <div className="cycle">
      <div className="surtitre">Cycle de vente : où j’en suis</div>
      <div className="frise">
        <div className="zone radar" role="group" aria-label="Radar">
          <strong className="zone-titre">Radar · {radar.total} sans rendez-vous</strong>
          <ol>
            {radar.sousEtapes.map((e) => (
              <li key={e.id}>
                <button aria-pressed={choisie === e.id} onClick={() => choisir(e.id)}>
                  <span className="pas-nom">{e.label}</span>
                  <strong>{e.nombre}</strong>
                </button>
              </li>
            ))}
          </ol>
        </div>
        <div className="porte">
          <span aria-hidden="true">→</span>1er rendez-vous
        </div>
        <div className="zone">
          <strong className="zone-titre">
            Pipeline · {nombre} {nombre > 1 ? 'opportunités' : 'opportunité'} · {montant(somme)}
          </strong>
          <ol aria-label="Cycle de vente">
            {cases.map((c) => (
              <li key={c.id}>
                <button aria-pressed={choisie === c.id} onClick={() => choisir(c.id)}>
                  <span className="pas-nom">{c.label}</span>
                  <strong>{c.nombre}</strong>
                  <span className="sous">{montant(c.montant)}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
        <dl className="frise-issues">
          <dt className="surtitre">Issue</dt>
          <dd className="gagnee">
            {issues.gagnees} gagnée{issues.gagnees > 1 ? 's' : ''}
          </dd>
          <dd className="perdue">
            {issues.perdues} perdue{issues.perdues > 1 ? 's' : ''}
          </dd>
        </dl>
      </div>
    </div>
  );
}
