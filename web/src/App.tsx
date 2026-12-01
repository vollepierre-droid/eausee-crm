import { useEffect, useState } from 'react';
import { useDonnees } from './api.js';
import { Secretaire } from './pages/secretaire/Secretaire.js';
import { lireRoute } from './route.js';
import { Barre } from './shell/Barre.js';
import { Crm } from './shell/Crm.js';
import { Etat, type EtatApp } from './shell/Etat.js';

function useRoute() {
  const [route, setRoute] = useState(() => lireRoute(location.hash));
  useEffect(() => {
    const lire = () => setRoute(lireRoute(location.hash));
    window.addEventListener('hashchange', lire);
    return () => window.removeEventListener('hashchange', lire);
  }, []);
  return route;
}

export function App() {
  const route = useRoute();
  const { donnees: etat, erreur, relire } = useDonnees<EtatApp>('/api/etat');
  useEffect(() => {
    const minuteur = setInterval(relire, 60_000);
    return () => clearInterval(minuteur);
  }, [relire]);
  return (
    <>
      <Barre courante={route.section} />
      <main className={route.section === 'secretaire' ? 'plein' : undefined}>
        {erreur && (
          <p className="bandeau erreur" role="alert">
            {erreur}
          </p>
        )}
        {etat && <Etat etat={etat} relire={relire} />}
        {route.section === 'secretaire' ? (
          <Secretaire />
        ) : (
          <Crm route={route} domaines={etat?.domaines ?? []} />
        )}
      </main>
    </>
  );
}
