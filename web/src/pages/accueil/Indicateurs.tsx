import type { Accueil } from '../../../../src/crm/accueil.js';
import { montant } from '../../format.js';
import { adresse, type Vue } from '../../route.js';

export function Indicateurs({ i, radar }: { i: Accueil['indicateurs']; radar: Accueil['radar'] }) {
  const ventes = i.ventesComptees;
  const reponses = radar.sousEtapes.find((e) => e.id === 'repondu')?.nombre ?? 0;
  const cartes: { vue: Vue; nom: string; valeur: string; detail: string }[] = [
    {
      vue: 'cycle',
      nom: 'Pipeline ouvert',
      valeur: montant(i.montant),
      detail: `${i.ouvertes} ${i.ouvertes > 1 ? 'opportunités' : 'opportunité'}`,
    },
    {
      vue: 'cycle',
      nom: 'Prévision pondérée',
      valeur: montant(i.pondere),
      detail: 'selon l’étape',
    },
    {
      vue: 'contributions',
      nom: 'Mes ventes comptées',
      valeur: ventes ? `${ventes.comptees} / ${ventes.objectif ?? '—'}` : '—',
      detail: ventes ? 'apportées ou gérées' : 'Choisissez « Je suis »',
    },
    {
      vue: 'cycle',
      nom: 'Radar',
      valeur: String(reponses),
      detail: 'ont répondu, rendez-vous à obtenir',
    },
  ];
  return (
    <ul className="indicateurs" aria-label="Indicateurs">
      {cartes.map((c) => (
        <li key={c.nom}>
          <a href={adresse(c.vue)}>
            <span className="surtitre">{c.nom}</span>
            <strong>{c.valeur}</strong>
            <span className="sous">{c.detail}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
