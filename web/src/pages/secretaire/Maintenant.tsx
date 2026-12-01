import type { Journee } from '../../../../src/crm/journee.js';
import type { Mode } from '../../../../src/planification/mode.js';
import { PriseDeNotes } from '../captures/PriseDeNotes.js';
import type { Actions } from './ecriture.js';
import { duree, heure, jourLong } from './temps.js';

const TITRES: Partial<Record<Mode, string>> = {
  avant: 'Votre journée est prête.',
  fond: 'Travail de fond, sans appels.',
  fin: 'Notez le compte rendu maintenant.',
  libre: 'Créneau libre.',
  pause: 'Pause.',
  bilan: 'On fait le bilan de la journée ?',
  terminee: 'À demain. Tout est noté.',
};

export function Maintenant({
  j,
  maintenant,
  actions,
  compteRendu,
}: {
  j: Journee;
  maintenant: Date;
  actions: Actions;
  compteRendu: (rendezVousId: string) => void;
}) {
  const c = j.courant;
  const tache = j.mode === 'bloc' ? c?.tache : null;
  const restant = c ? Date.parse(c.fin) - maintenant.getTime() : null;
  const demain = j.aVenir[0];
  return (
    <section className="carte sec-centre" aria-label="Maintenant">
      <div className="entete">
        <div>
          <div className="surtitre">{j.mode === 'fin' && c ? c.titre : 'Maintenant'}</div>
          <h1>{TITRES[j.mode] ?? c?.titre ?? ''}</h1>
        </div>
        {restant !== null && <div className="sec-restant">{duree(restant)}</div>}
      </div>
      {(tache?.contexte ?? c?.contexte) && (
        <div className="sec-contexte">
          <div className="surtitre">
            Dernier échange · {jourLong((tache?.contexte ?? c!.contexte)!.date)}
          </div>
          <div className="texte-libre">{(tache?.contexte ?? c!.contexte)!.texte}</div>
        </div>
      )}
      {tache && (
        <>
          <p>
            {[tache.organisation?.nom, tache.contact?.nom].filter(Boolean).join(' · ')}
            {tache.contact?.telephone && (
              <>
                {' · '}
                <span className="date">{tache.contact.telephone}</span>
              </>
            )}
          </p>
          <div className="ligne">
            <button className="principal" onClick={() => void actions.fait(tache.id)}>
              Fait
            </button>
            <button onClick={() => void actions.reporter(tache.id)}>Reporter</button>
          </div>
        </>
      )}
      {c && c.personnes.length > 0 && <p>{c.personnes.join(', ')}</p>}
      {j.mode === 'rdv' && c?.id && <PriseDeNotes key={c.id} rendezVousId={c.id} />}
      {(j.mode === 'rdv' || j.mode === 'fin') && (
        <p className="ligne">
          {j.mode === 'fin' && c?.id && (
            <button className="principal" onClick={() => compteRendu(c.id!)}>
              Compte rendu
            </button>
          )}
          <a
            className="bouton"
            href={c?.organisation ? `#/organisations/${c.organisation.id}` : '#/organisations'}
          >
            Ouvrir la fiche
          </a>
        </p>
      )}
      {j.mode === 'bilan' && (
        <>
          <p>{j.faites.length} tâche(s) faite(s). Ce qui glisse :</p>
          <ul className="liste">
            {j.relances.map((t) => (
              <li key={t.id}>{t.titre}</li>
            ))}
          </ul>
          <p className="ligne">
            <button
              className="principal"
              disabled={j.relances.length === 0}
              onClick={() => void actions.reporterTout(j.relances.map((t) => t.id))}
            >
              Confirmer les reports
            </button>
          </p>
        </>
      )}
      {j.mode === 'terminee' && (
        <p>
          {j.faites.length} tâche(s) faite(s).
          {demain ? ` Prochain jour chargé : ${jourLong(demain.jour)}.` : ''}
        </p>
      )}
      {actions.message && (
        <p
          className={actions.message.erreur ? 'bandeau erreur' : 'bandeau'}
          role={actions.message.erreur ? 'alert' : 'status'}
        >
          {actions.message.texte}
        </p>
      )}
      <div className="sec-ensuite">
        {j.suivants.length > 0 && <div className="surtitre">Ensuite</div>}
        <ul className="liste">
          {j.suivants.map((s, i) => (
            <li key={`${s.genre}-${s.id ?? i}`}>
              <span className="date">{heure(s.debut)}</span> {s.titre}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
