import { Agenda } from '../pages/agenda/Agenda.js';
import { Fiche } from '../pages/Fiche.js';
import { Organisations } from '../pages/Organisations.js';
import { Pipeline } from '../pages/Pipeline.js';
import { adresse, type Route, type Vue } from '../route.js';

const RUBRIQUES: { nom: string; vues: Vue[] }[] = [
  { nom: 'Cycle de vente', vues: ['cycle'] },
  { nom: 'Fiches', vues: ['entreprises', 'contacts', 'opportunites', 'activites'] },
  { nom: 'Agenda', vues: ['agenda', 'rendez-vous'] },
];

export function Crm({
  route,
  domaines,
}: {
  route: Extract<Route, { section: 'crm' }>;
  domaines: string[];
}) {
  // The overview is not written yet: the companies stand in for it.
  const vue = route.vue === 'accueil' ? 'entreprises' : route.vue;
  return (
    <div className="page">
      <div className="crm-entete">
        <h1>CRM</h1>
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
      {vue === 'cycle' && <Pipeline />}
      {(vue === 'agenda' || vue === 'rendez-vous') && <Agenda />}
      {(vue === 'entreprises' ||
        vue === 'contacts' ||
        vue === 'opportunites' ||
        vue === 'activites') &&
        (vue === 'entreprises' && route.id ? (
          <Fiche key={route.id} id={route.id} domaines={domaines} />
        ) : (
          <Organisations domaines={domaines} />
        ))}
    </div>
  );
}
