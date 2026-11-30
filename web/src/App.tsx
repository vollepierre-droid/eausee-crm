import { useEffect, useState } from 'react';
import { useDonnees } from './api.js';
import { Barre, SECTIONS, type Section } from './shell/Barre.js';
import { Etat, type EtatApp } from './shell/Etat.js';

const DEFAUT: Section = 'organisations';

function lireRoute(): { section: Section; id: string | null } {
  const [, section, id] = location.hash.split('/');
  const connue = SECTIONS.find(([s]) => s === section)?.[0];
  return { section: connue ?? DEFAUT, id: id || null };
}

function useRoute() {
  const [route, setRoute] = useState(lireRoute);
  useEffect(() => {
    const lire = () => setRoute(lireRoute());
    window.addEventListener('hashchange', lire);
    return () => window.removeEventListener('hashchange', lire);
  }, []);
  return route;
}

export function App() {
  const { section } = useRoute();
  const { donnees: etat, erreur, relire } = useDonnees<EtatApp>('/api/etat');
  useEffect(() => {
    const minuteur = setInterval(relire, 60_000);
    return () => clearInterval(minuteur);
  }, [relire]);
  return (
    <>
      <Barre courante={section} />
      <main>
        {erreur && (
          <p className="bandeau erreur" role="alert">
            {erreur}
          </p>
        )}
        {etat && <Etat etat={etat} relire={relire} />}
        {(section === 'secretaire' || section === 'agenda') && (
          <section className="carte vide">
            <h1>Bientôt</h1>
            <p>Cette section arrive avec le prochain lot.</p>
          </section>
        )}
      </main>
    </>
  );
}
