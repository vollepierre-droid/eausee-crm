import type { Priorite } from '../../../../src/crm/priorites.js';
import { date } from '../../format.js';
import { adresse, VUE_DE } from '../../route.js';

const MOTIFS = {
  retard: 'En retard',
  jour: 'Aujourd’hui',
  sans_activite: 'Sans activité',
  refroidit: 'Refroidit',
} as const;

export function ATraiter({ priorites }: { priorites: Priorite[] }) {
  return (
    <section className="carte" aria-label="À traiter en priorité">
      <div className="entete">
        <h2>À traiter en priorité</h2>
        <a href={adresse('activites')}>Toutes les activités</a>
      </div>
      <ul className="liste">
        {priorites.map((p) => (
          <li key={`${p.cible.type}-${p.cible.id}`}>
            <span className={p.motif === 'retard' ? 'badge alerte' : 'badge'}>
              {MOTIFS[p.motif]}
            </span>{' '}
            <a href={adresse(VUE_DE[p.cible.type], p.cible.id)}>{p.cible.nom}</a>
            <span className="sous">
              {p.texte}
              {p.date && ` · ${date(p.date)}`}
            </span>
          </li>
        ))}
      </ul>
      {priorites.length === 0 && <p>Rien d’urgent.</p>}
    </section>
  );
}
