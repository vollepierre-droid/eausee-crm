import { useState } from 'react';
import type { Journee } from '../../../../src/crm/journee.js';
import { adresse } from '../../route.js';
import type { Actions } from './ecriture.js';
import { heure } from './temps.js';

// What is left of the day, in order, without what « Maintenant » already shows.
export function Suite({
  j,
  maintenant,
  actions,
}: {
  j: Journee;
  maintenant: Date;
  actions: Actions;
}) {
  const [nonPlaces, setNonPlaces] = useState(false);
  const [faites, setFaites] = useState(false);
  const c = j.courant;
  const elements = j.elements.filter(
    (e) =>
      Date.parse(e.fin) > maintenant.getTime() &&
      !(c && e.genre === c.genre && e.id === c.id && e.fin === c.fin),
  );
  return (
    <section className="carte page" aria-label="La suite de ma journée">
      <h2>La suite de ma journée</h2>
      <ul className="liste">
        {elements.map((e, i) => (
          <li key={`${e.genre}-${e.id ?? i}`} className="activite">
            <span className="date">{heure(e.debut)}</span>
            <span className="tache-texte">{e.titre}</span>
            {e.genre === 'rdv' && e.id && <a href={adresse('rendez-vous', e.id)}>Préparer</a>}
            {e.genre === 'bloc' && e.id && (
              <>
                <button aria-label={`Fait : ${e.titre}`} onClick={() => void actions.fait(e.id!)}>
                  Fait
                </button>
                <button
                  aria-label={`Reporter : ${e.titre}`}
                  onClick={() => void actions.reporter(e.id!)}
                >
                  Reporter
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      {elements.length === 0 && <p>Plus rien de prévu aujourd’hui.</p>}
      {j.nonPlaces.length > 0 && (
        <>
          <button className="nu" aria-expanded={nonPlaces} onClick={() => setNonPlaces(!nonPlaces)}>
            Ne rentre pas aujourd’hui · {j.nonPlaces.length}
          </button>
          {nonPlaces && (
            <ul className="liste">
              {j.nonPlaces.map((t) => (
                <li key={t.id}>{t.titre === '' ? '—' : t.titre}</li>
              ))}
            </ul>
          )}
        </>
      )}
      {j.faites.length > 0 && (
        <>
          <button className="nu" aria-expanded={faites} onClick={() => setFaites(!faites)}>
            Fait aujourd’hui · {j.faites.length}
          </button>
          {faites && (
            <ul className="liste">
              {j.faites.map((t) => (
                <li key={t.id}>{t.titre}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
