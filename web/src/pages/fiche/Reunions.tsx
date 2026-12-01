import type { FicheCommune } from '../../../../src/crm/fiches.js';
import { dateHeure } from '../../format.js';
import { adresse } from '../../route.js';

export function Reunions({ reunions }: { reunions: FicheCommune['reunions'] }) {
  return (
    <section className="carte">
      <h3>Réunions</h3>
      <ul className="liste">
        {reunions.map((r) => (
          <li key={r.id}>
            <span className="date">{dateHeure(r.debut)}</span>{' '}
            <a href={adresse('rendez-vous', r.id)}>{r.titre}</a>
            {r.compteRendu && <span className="badge">Compte rendu fait</span>}
          </li>
        ))}
      </ul>
      {reunions.length === 0 && <p>Aucune réunion.</p>}
    </section>
  );
}
