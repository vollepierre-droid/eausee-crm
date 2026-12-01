import { useEffect, useRef } from 'react';
import type { Accueil } from '../../../../src/crm/accueil.js';
import { useDonnees } from '../../api.js';
import { montant } from '../../format.js';
import { adresse, type Vue } from '../../route.js';

// `lecture` changes each time the day is read again: the figures follow.
export function Ventes({ lecture }: { lecture: string }) {
  const { donnees: a, erreur, relire } = useDonnees<Accueil>('/api/crm/accueil');
  const derniere = useRef(lecture);
  useEffect(() => {
    if (derniere.current === lecture) return;
    derniere.current = lecture;
    relire();
  }, [lecture, relire]);
  const i = a?.indicateurs;
  const chiffres: [Vue, string, string][] = i
    ? [
        ['cycle', 'Pipeline ouvert', montant(i.montant)],
        ['opportunites', 'Opportunités en cours', String(i.ouvertes)],
        ['activites', 'Activités en retard', String(i.retards)],
        ['agenda', 'Rendez-vous à venir', String(i.rdvSept)],
      ]
    : [];
  return (
    <section className="carte page" aria-label="Mes ventes">
      <h2>Mes ventes</h2>
      {erreur && !a && <p className="sous">Chiffres indisponibles.</p>}
      <ul className="ventes">
        {chiffres.map(([vue, nom, valeur]) => (
          <li key={nom}>
            <a href={adresse(vue)}>
              <strong>{valeur}</strong>
              <span className="sous">{nom}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
