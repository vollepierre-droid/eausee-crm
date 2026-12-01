import type { Journee } from '../../../../src/crm/journee.js';
import { adresse } from '../../route.js';
import { duree, heure, jourLong } from './temps.js';

export function EnTete({ j, maintenant }: { j: Journee; maintenant: Date }) {
  const dans = j.prochain ? Date.parse(j.prochain.debut) - maintenant.getTime() : 0;
  return (
    <div className="sec-tete carte">
      <div>
        <span className="sec-heure">{heure(maintenant)}</span> {jourLong(j.jour)}
      </div>
      <dl className="sec-reperes">
        {(
          [
            [j.reperes.rdv, 'rendez-vous'],
            [j.reperes.taches, 'tâches du jour'],
            [j.reperes.retard, 'en retard'],
          ] as const
        ).map(([v, l]) => (
          <div key={l} className={l === 'en retard' && v > 0 ? 'retard' : undefined}>
            <dt>{v}</dt>
            <dd>{l}</dd>
          </div>
        ))}
      </dl>
      <p className="badge">
        {j.prochain
          ? `Prochain rendez-vous : ${j.prochain.titre}, ${heure(j.prochain.debut)} · dans ${duree(dans)}`
          : 'Plus de rendez-vous aujourd’hui'}
      </p>
      <a className="bouton" href={adresse('agenda')}>
        Voir l’agenda
      </a>
    </div>
  );
}
