import type { TacheVue } from '../../../../src/crm/taches.js';
import { date } from '../../format.js';
import { TYPES } from '../agenda/commun.js';
import type { Ecrire } from './ecriture.js';

export function Activites({
  titre,
  activites,
  ecrire,
}: {
  titre: string;
  activites: TacheVue[];
  ecrire: Ecrire;
}) {
  return (
    <section className="carte" aria-label={titre}>
      <h3>{titre}</h3>
      <ul className="liste">
        {activites.map((t) => (
          <li key={t.id}>
            <label className="cap-case">
              <input
                type="checkbox"
                aria-label={`Marquer faite : ${t.titre}`}
                checked={false}
                onChange={() => void ecrire(`/api/taches/${t.id}/fait`, 'POST', {})}
              />
              <span className="tache-texte">{t.titre}</span>
            </label>
            <span className="sous">
              {TYPES[t.type]} · {date(t.echeance)}
            </span>
          </li>
        ))}
      </ul>
      {activites.length === 0 && <p>Aucune activité prévue.</p>}
    </section>
  );
}
