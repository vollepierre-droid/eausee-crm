import type { Accueil } from '../../../../src/crm/accueil.js';
import { dateHeure } from '../../format.js';
import { adresse } from '../../route.js';

export function Prochains({ rendezVous }: { rendezVous: Accueil['prochains'] }) {
  return (
    <section className="carte" aria-label="Prochains rendez-vous">
      <div className="entete">
        <h2>Prochains rendez-vous</h2>
        <a href={adresse('agenda')}>Agenda</a>
      </div>
      <ul className="liste">
        {rendezVous.map((r) => (
          <li key={r.id}>
            <span className="date">{dateHeure(r.debut)}</span> <strong>{r.titre}</strong>
            {r.organisation && <span className="sous">{r.organisation}</span>}{' '}
            <a href={adresse('rendez-vous', r.id)}>Préparer</a>
          </li>
        ))}
      </ul>
      {rendezVous.length === 0 && <p>Aucun rendez-vous à venir.</p>}
    </section>
  );
}
