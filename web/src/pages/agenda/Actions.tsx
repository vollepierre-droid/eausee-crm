import { useState } from 'react';
import type { Semaine } from '../../../../src/crm/agenda.js';
import type { Ecrire } from '../fiche/ecriture.js';
import { LigneActivite } from '../listes/Activites.js';
import { jourParis, nomJour } from './dates.js';

// What follows from the activities, next to the meetings.
export function Actions({
  jours,
  data,
  ecrire,
  toutReporter,
}: {
  jours: string[];
  data: Semaine;
  ecrire: Ecrire;
  toutReporter(): void;
}) {
  const [confirmer, setConfirmer] = useState(false);
  return (
    <aside className="carte actions" aria-label="Mes actions">
      <h2>Mes actions</h2>
      {data.enRetard.length > 0 && (
        <>
          <div className="entete">
            <strong className="retard">En retard ({data.enRetard.length})</strong>
            {!confirmer && (
              <button onClick={() => setConfirmer(true)}>Tout reporter à aujourd’hui</button>
            )}
          </div>
          {confirmer && (
            <div className="bandeau ligne" role="group" aria-label="Confirmation">
              <span>Reporter les {data.enRetard.length} activités en retard à aujourd’hui ?</span>
              <button
                className="principal"
                onClick={() => {
                  setConfirmer(false);
                  toutReporter();
                }}
              >
                Confirmer
              </button>
              <button onClick={() => setConfirmer(false)}>Annuler</button>
            </div>
          )}
          <ul className="liste">
            {data.enRetard.map((t) => (
              <LigneActivite key={t.id} t={t} ecrire={ecrire} />
            ))}
          </ul>
        </>
      )}
      {jours.map((j) => {
        const liste = data.taches.filter((t) => jourParis(new Date(t.echeance!)) === j);
        return (
          <section key={j} aria-label={nomJour(j)} className="actions-jour">
            <strong>{nomJour(j)}</strong>
            <ul className="liste">
              {liste.map((t) => (
                <LigneActivite key={t.id} t={t} ecrire={ecrire} />
              ))}
            </ul>
            {liste.length === 0 && <span className="sous">Aucune activité</span>}
          </section>
        );
      })}
    </aside>
  );
}
