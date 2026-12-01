import type { Accueil } from '../../../../src/crm/accueil.js';
import { dateHeure, montant } from '../../format.js';
import { adresse } from '../../route.js';

export function Indicateurs({ i }: { i: Accueil['indicateurs'] }) {
  const cartes = [
    {
      vue: 'cycle',
      nom: 'Pipeline ouvert',
      valeur: montant(i.montant),
      detail: `${i.ouvertes} ${i.ouvertes > 1 ? 'opportunités' : 'opportunité'}`,
    },
    { vue: 'cycle', nom: 'Prévision pondérée', valeur: montant(i.pondere), detail: '' },
    {
      vue: 'agenda',
      nom: 'Rendez-vous à 7 jours',
      valeur: String(i.rdvSept),
      detail: i.prochainRdv ? `Prochain : ${dateHeure(i.prochainRdv)}` : 'Aucun à venir',
    },
    {
      vue: 'activites',
      nom: 'Activités en retard',
      valeur: String(i.retards),
      detail: '',
    },
  ] as const;
  return (
    <ul className="indicateurs" aria-label="Indicateurs">
      {cartes.map((c) => (
        <li key={c.nom}>
          <a
            href={adresse(c.vue)}
            className={c.nom === 'Activités en retard' && i.retards ? 'retard' : ''}
          >
            <span className="surtitre">{c.nom}</span>
            <strong>{c.valeur}</strong>
            <span className="sous">{c.detail}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
