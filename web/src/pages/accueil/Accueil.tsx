import type { Accueil as Donnees } from '../../../../src/crm/accueil.js';
import { useDonnees } from '../../api.js';
import { adresse } from '../../route.js';
import { Chargement } from '../commun.js';
import { Frise } from '../cycle/Frise.js';
import { ATraiter } from './ATraiter.js';
import { Indicateurs } from './Indicateurs.js';
import { Prochains } from './Prochains.js';

// What is going on commercially, at a glance; everything else opens on a click.
export function Accueil() {
  const { donnees, erreur } = useDonnees<Donnees>('/api/crm/accueil');
  if (!donnees) return <Chargement erreur={erreur} />;
  return (
    <section className="page">
      {erreur && <Chargement erreur={erreur} />}
      <Indicateurs i={donnees.indicateurs} />
      <Frise
        cases={donnees.frise}
        issues={donnees.issues}
        choisie={null}
        choisir={() => {
          location.hash = adresse('cycle');
        }}
      />
      <div className="deux">
        <ATraiter priorites={donnees.priorites} />
        <Prochains rendezVous={donnees.prochains} />
      </div>
    </section>
  );
}
