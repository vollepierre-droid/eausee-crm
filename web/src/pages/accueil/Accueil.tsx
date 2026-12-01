import type { Accueil as Donnees } from '../../../../src/crm/accueil.js';
import { useDonnees } from '../../api.js';
import { useProfil } from '../../profil.js';
import { adresse } from '../../route.js';
import { Chargement } from '../commun.js';
import { Frise } from '../cycle/Frise.js';
import { ATraiter } from './ATraiter.js';
import { Indicateurs } from './Indicateurs.js';
import { Prochains } from './Prochains.js';

// What is going on commercially, at a glance; everything else opens on a click.
export function Accueil() {
  const { courant } = useProfil();
  const { donnees, erreur } = useDonnees<Donnees>(
    `/api/crm/accueil${courant ? `?profil=${courant}` : ''}`,
  );
  if (!donnees) return <Chargement erreur={erreur} />;
  return (
    <section className="page">
      {erreur && <Chargement erreur={erreur} />}
      <Indicateurs i={donnees.indicateurs} radar={donnees.radar} />
      <Frise
        radar={donnees.radar}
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
