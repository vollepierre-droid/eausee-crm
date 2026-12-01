import type { Semaine } from '../../../../src/crm/agenda.js';
import { heure } from '../secretaire/temps.js';
import type { Gestes } from './commun.js';
import { jourParis, nomJour } from './dates.js';
import { LigneTache } from './LigneTache.js';

export function Liste({ jours, data, gestes }: { jours: string[]; data: Semaine; gestes: Gestes }) {
  return (
    <>
      {jours.map((j) => {
        const rdv = data.rdv.filter((r) => jourParis(new Date(r.debut)) === j);
        const taches = data.taches.filter((t) => jourParis(new Date(t.echeance!)) === j);
        return (
          <section key={j} className="carte">
            <h3>{nomJour(j)}</h3>
            <div className="trois">
              <div>
                <div className="surtitre">Rendez-vous</div>
                {rdv.map((r) => (
                  <p key={r.id}>
                    <span className="date">
                      {r.journeeEntiere ? 'Journée' : `${heure(r.debut)} – ${heure(r.fin)}`}
                    </span>{' '}
                    {r.titre}
                  </p>
                ))}
                {rdv.length === 0 && <p className="sous">Aucun rendez-vous</p>}
              </div>
              <div>
                <div className="surtitre">Tâches</div>
                {taches.map((t) => (
                  <LigneTache key={t.id} t={t} gestes={gestes} />
                ))}
                {taches.length === 0 && <p className="sous">Aucune tâche</p>}
              </div>
            </div>
          </section>
        );
      })}
    </>
  );
}
