import { Fragment, useRef, useState } from 'react';
import { Accueil } from '../pages/accueil/Accueil.js';
import { Recherche } from '../pages/crm/Recherche.js';
import { Contributions } from '../pages/radar/Contributions.js';
import { Profil } from '../pages/radar/Profil.js';
import { Creer } from '../pages/crm/Creer.js';
import { RendezVous } from '../pages/rendezvous/RendezVous.js';
import { Agenda } from '../pages/agenda/Agenda.js';
import { Panneau } from '../pages/fiche/Panneau.js';
import { Activites } from '../pages/listes/Activites.js';
import { Contacts } from '../pages/listes/Contacts.js';
import { Entreprises } from '../pages/listes/Entreprises.js';
import { Opportunites } from '../pages/listes/Opportunites.js';
import { Selecteur } from '../pages/listes/Table.js';
import { Cycle } from '../pages/cycle/Cycle.js';
import { adresse, VUE_DE, type Route, type Vue } from '../route.js';

const RUBRIQUES: { nom: string; vues: Vue[] }[] = [
  { nom: 'Vue d’ensemble', vues: ['accueil'] },
  { nom: 'Cycle de vente', vues: ['cycle'] },
  { nom: 'Fiches', vues: ['entreprises', 'contacts', 'opportunites', 'activites'] },
  { nom: 'Agenda', vues: ['agenda', 'rendez-vous'] },
  { nom: 'Contributions', vues: ['contributions'] },
];

export function Crm({
  route,
  domaines,
}: {
  route: Extract<Route, { section: 'crm' }>;
  domaines: string[];
}) {
  // A record opens over the screen last shown, and closing it comes back there.
  const type = (['entreprise', 'contact', 'affaire'] as const).find((t) => VUE_DE[t] === route.vue);
  const fiche = type && route.id ? { type, id: route.id } : null;
  const [fond, setFond] = useState<Vue>(route.vue);
  if (!fiche && fond !== route.vue) setFond(route.vue);
  const dessous = fiche ? fond : route.vue;
  const vue = dessous;
  // What the record panel or the creation wrote: the screen under it is read again.
  const [lecture, setLecture] = useState(0);
  const modifie = useRef(false);
  const relire = () => setLecture((n) => n + 1);
  return (
    <div className="page">
      <div className="crm-entete">
        <div className="haut">
          <h1>CRM</h1>
          <Recherche />
          <Profil />
          <Creer apres={relire} />
        </div>
        <nav aria-label="Rubriques du CRM">
          {RUBRIQUES.map((r) => (
            <a
              key={r.nom}
              href={adresse(r.vues[0]!)}
              aria-current={r.vues.includes(vue) ? 'page' : undefined}
            >
              {r.nom}
            </a>
          ))}
        </nav>
      </div>
      <Fragment key={lecture}>
        {vue === 'accueil' && <Accueil />}
        {vue === 'cycle' && <Cycle />}
        {(vue === 'agenda' || vue === 'rendez-vous') && (
          <nav aria-label="Vues de l’agenda" className="objets">
            <a href={adresse('agenda')} aria-current={vue === 'agenda' ? 'page' : undefined}>
              Agenda
            </a>
            <a
              href={adresse('rendez-vous')}
              aria-current={vue === 'rendez-vous' ? 'page' : undefined}
            >
              Rendez-vous
            </a>
          </nav>
        )}
        {vue === 'agenda' && <Agenda />}
        {vue === 'rendez-vous' && <RendezVous id={route.id} />}
        {RUBRIQUES[2]!.vues.includes(vue) && <Selecteur courante={vue} />}
        {vue === 'entreprises' && <Entreprises domaines={domaines} />}
        {vue === 'contacts' && <Contacts />}
        {vue === 'opportunites' && <Opportunites />}
        {vue === 'activites' && <Activites />}
        {vue === 'contributions' && <Contributions />}
      </Fragment>
      {fiche && (
        <Panneau
          key={`${fiche.type}-${fiche.id}`}
          {...fiche}
          ecrit={() => {
            modifie.current = true;
          }}
          fermer={() => {
            if (modifie.current) relire();
            modifie.current = false;
            location.hash = adresse(dessous);
          }}
        />
      )}
    </div>
  );
}
