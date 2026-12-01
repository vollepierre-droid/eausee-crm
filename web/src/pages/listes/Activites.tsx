import { useState } from 'react';
import type { Activites as Donnees } from '../../../../src/crm/activites.js';
import type { TacheVue } from '../../../../src/crm/taches.js';
import { useDonnees } from '../../api.js';
import { date } from '../../format.js';
import { adresse } from '../../route.js';
import { TYPES } from '../agenda/commun.js';
import { instantParis, memeHeure } from '../agenda/dates.js';
import { Chargement } from '../commun.js';
import { useEcriture, type Ecrire } from '../fiche/ecriture.js';

const GROUPES = [
  ['enRetard', 'En retard'],
  ['duJour', 'Aujourd’hui'],
  ['aVenir', 'À venir'],
] as const;
const HEURE = 9 * 60 + 30;

export function LigneActivite({ t, ecrire }: { t: TacheVue; ecrire: Ecrire }) {
  const [jour, setJour] = useState('');
  if (t.fait) {
    return (
      <li className="activite">
        <input type="checkbox" aria-label={`Faite : ${t.titre}`} checked disabled readOnly />
        <span className="tache-texte faite">{t.titre}</span>
      </li>
    );
  }
  const reporter = () =>
    ecrire(`/api/taches/${t.id}/reporter`, 'POST', {
      // The time of day is kept.
      echeance: t.echeance ? memeHeure(t.echeance, jour) : instantParis(jour, HEURE).toISOString(),
    });
  return (
    <li className="activite">
      <input
        type="checkbox"
        aria-label={`Marquer faite : ${t.titre}`}
        checked={false}
        onChange={() => void ecrire(`/api/taches/${t.id}/fait`, 'POST', {})}
      />
      <span className="tache-texte">
        <strong>{t.titre}</strong>
        <span className="sous">
          {TYPES[t.type]} · {date(t.echeance)}
          {t.contact && ` · ${t.contact.nom}`}
          {t.organisation && (
            <>
              {' · '}
              <a href={adresse('entreprises', t.organisation.id)}>{t.organisation.nom}</a>
            </>
          )}
        </span>
      </span>
      <input
        type="date"
        aria-label={`Nouvelle date : ${t.titre}`}
        value={jour}
        onChange={(e) => setJour(e.target.value)}
      />
      <button aria-label={`Reporter : ${t.titre}`} disabled={!jour} onClick={() => void reporter()}>
        Reporter
      </button>
    </li>
  );
}

export function Activites() {
  const { donnees, erreur, relire } = useDonnees<Donnees>('/api/activites');
  const { message, ecrire } = useEcriture(relire);
  return (
    <section className="page">
      {message && (
        <p
          className={message.erreur ? 'bandeau erreur' : 'bandeau'}
          role={message.erreur ? 'alert' : 'status'}
        >
          {message.texte}
        </p>
      )}
      {erreur && <Chargement erreur={erreur} />}
      {!donnees
        ? !erreur && <Chargement erreur={null} />
        : GROUPES.map(([cle, nom]) => (
            <section key={cle} className="carte">
              <h3>{nom}</h3>
              <ul className="liste">
                {donnees[cle].map((t) => (
                  <LigneActivite key={t.id} t={t} ecrire={ecrire} />
                ))}
              </ul>
              {donnees[cle].length === 0 && <p>Rien.</p>}
            </section>
          ))}
    </section>
  );
}
