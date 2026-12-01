import { useEffect, useState } from 'react';
import { useDonnees } from './api.js';
import { Agenda } from './pages/agenda/Agenda.js';
import { Clients } from './pages/Clients.js';
import { Fiche } from './pages/Fiche.js';
import { Organisations } from './pages/Organisations.js';
import { Pipeline } from './pages/Pipeline.js';
import { Secretaire } from './pages/secretaire/Secretaire.js';
import { Barre, SECTIONS, type Section } from './shell/Barre.js';
import { Etat, type EtatApp } from './shell/Etat.js';

const DEFAUT: Section = 'secretaire';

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
  const { section, id } = useRoute();
  const { donnees: etat, erreur, relire } = useDonnees<EtatApp>('/api/etat');
  useEffect(() => {
    const minuteur = setInterval(relire, 60_000);
    return () => clearInterval(minuteur);
  }, [relire]);
  return (
    <>
      <Barre courante={section} />
      <main className={section === 'secretaire' ? 'plein' : undefined}>
        {erreur && (
          <p className="bandeau erreur" role="alert">
            {erreur}
          </p>
        )}
        {etat && <Etat etat={etat} relire={relire} />}
        {section === 'organisations' &&
          (id ? (
            <Fiche key={id} id={id} domaines={etat?.domaines ?? []} />
          ) : (
            <Organisations domaines={etat?.domaines ?? []} />
          ))}
        {section === 'clients' && <Clients />}
        {section === 'pipeline' && <Pipeline />}
        {section === 'secretaire' && <Secretaire />}
        {section === 'agenda' && <Agenda />}
      </main>
    </>
  );
}
