import type { Journee } from '../../../../src/crm/journee.js';
import type { Actions } from './ecriture.js';
import { couleur, jourLong } from './temps.js';

export function Colonne({ j, actions }: { j: Journee; actions: Actions }) {
  return (
    <aside
      className={`carte sec-colonne${j.mode === 'rdv' ? ' attenue' : ''}`}
      aria-label="Relances et à venir"
    >
      <div className="surtitre">Relances du jour · {j.relances.length}</div>
      {j.relances.map((t) => (
        <div key={t.id} className="sec-relance">
          <strong>
            <span className="pastille" style={{ background: couleur(t.domaine) }} />
            {t.titre}
          </strong>
          <span className="sous">{t.organisation?.nom}</span>
          {t.contexte && <span className="sous">{t.contexte.texte}</span>}
          <div className="ligne">
            <button aria-label={`Fait : ${t.titre}`} onClick={() => void actions.fait(t.id)}>
              Fait
            </button>
            <button
              aria-label={`Reporter : ${t.titre}`}
              onClick={() => void actions.reporter(t.id)}
            >
              Reporter
            </button>
          </div>
        </div>
      ))}
      {j.nonPlaces.length > 0 && (
        <>
          <div className="surtitre">Ne rentre pas aujourd’hui · {j.nonPlaces.length}</div>
          <ul className="liste">
            {j.nonPlaces.map((t) => (
              <li key={t.id}>{t.titre === '' ? '—' : t.titre}</li>
            ))}
          </ul>
        </>
      )}
      <div className="surtitre">Les 7 prochains jours</div>
      <ul className="liste">
        {j.aVenir.map((a) => (
          <li key={a.jour}>
            <span className="date">{jourLong(a.jour)}</span> {a.titres.join(' ; ')}
          </li>
        ))}
      </ul>
      {j.refroidissent.length > 0 && (
        <>
          <div className="surtitre">Relations qui refroidissent</div>
          <ul className="liste">
            {j.refroidissent.map((r) => (
              <li key={r.id}>
                <a href={`#/organisations/${r.id}`}>{r.nom}</a> : {r.jours} jours (rythme {r.rythme}
                )
              </li>
            ))}
          </ul>
        </>
      )}
    </aside>
  );
}
