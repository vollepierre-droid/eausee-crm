import { useState } from 'react';
import type { ActionPreparee } from '../../../../../src/crm/relances.js';
import { annonceEcriture } from '../../../api.js';
import { Etape, type Issue } from './Etape.js';

export function Sequence({
  actions,
  reportsJours,
  masquee,
  fermer,
}: {
  actions: ActionPreparee[];
  reportsJours: number[];
  // Hidden without being unmounted: what was typed comes back after the meeting.
  masquee: boolean;
  fermer: () => void;
}) {
  // The list as launched: later readings of the queue do not move it.
  const [liste] = useState(actions);
  const [rang, setRang] = useState(0);
  const [bilan, setBilan] = useState({ faites: 0, reportees: 0, passees: 0 });
  const [simulation, setSimulation] = useState(false);
  const courante = liste[rang];

  const avancer = (issue: Issue, simulee: boolean) => {
    setBilan((b) => ({ ...b, [issue]: b[issue] + 1 }));
    if (simulee) setSimulation(true);
    setRang((r) => r + 1);
  };

  return (
    <div className="seq-voile" hidden={masquee}>
      <div className="carte seq" role="dialog" aria-modal="true" aria-label="Séquence">
        <div className="seq-tete">
          <div>
            <h1>{courante?.organisation ?? 'Séquence terminée'}</h1>
            {courante && (
              <div className="sous">
                {[`Action ${rang + 1} sur ${liste.length}`, courante.contact?.nom]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            )}
          </div>
          <button onClick={fermer}>Fermer</button>
        </div>
        <progress max={liste.length} value={rang} aria-label="Avancement" />
        {simulation && (
          <p className="bandeau" role="status">
            {annonceEcriture({ simulation })}
          </p>
        )}
        {courante ? (
          <Etape
            key={courante.cle}
            action={courante}
            reportsJours={reportsJours}
            avancer={avancer}
          />
        ) : (
          <p className="seq-bilan">
            {liste.length} action(s) passée(s) en revue : {bilan.faites} faite(s), {bilan.reportees}{' '}
            reportée(s) ou écartée(s), {bilan.passees} laissée(s) pour plus tard.
          </p>
        )}
      </div>
    </div>
  );
}
