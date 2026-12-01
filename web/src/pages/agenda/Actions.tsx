import type { Semaine } from '../../../../src/crm/agenda.js';
import { zone, type Gestes } from './commun.js';
import { jourParis, nomJour } from './dates.js';
import { LigneTache } from './LigneTache.js';

export function Actions({
  jours,
  data,
  gestes,
  toutReporter,
}: {
  jours: string[];
  data: Semaine;
  gestes: Gestes;
  toutReporter(): void;
}) {
  return (
    <aside className="carte actions" aria-label="Mes actions">
      <h2>Mes actions</h2>
      {data.enRetard.length > 0 && (
        <>
          <div className="entete">
            <strong className="retard">En retard ({data.enRetard.length})</strong>
            <button onClick={toutReporter}>Tout reporter à aujourd’hui</button>
          </div>
          {data.enRetard.map((t) => (
            <LigneTache key={t.id} t={t} gestes={gestes} />
          ))}
        </>
      )}
      {jours.map((j) => {
        const liste = data.taches.filter((t) => jourParis(new Date(t.echeance!)) === j);
        return (
          <section key={j} aria-label={nomJour(j)} className="actions-jour" {...zone(j, gestes)}>
            <strong>{nomJour(j)}</strong>
            {liste.map((t) => (
              <LigneTache key={t.id} t={t} gestes={gestes} />
            ))}
            {liste.length === 0 && <span className="sous">Aucune tâche</span>}
          </section>
        );
      })}
      <p className="sous">Glissez une action sur un jour pour la déplacer.</p>
    </aside>
  );
}
