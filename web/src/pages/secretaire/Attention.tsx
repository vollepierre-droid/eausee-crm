import type { CaptureVue } from '../../../../src/crm/captures.js';
import type { Journee } from '../../../../src/crm/journee.js';
import { adresse } from '../../route.js';
import { ATraiter } from '../captures/ATraiter.js';

export function Attention({
  j,
  captures,
  ouvrirCapture,
  compteRendu,
}: {
  j: Journee;
  captures: CaptureVue[];
  ouvrirCapture: (c: CaptureVue) => void;
  compteRendu: (rendezVousId: string) => void;
}) {
  const rien =
    !j.sansActivite.length && !j.refroidissent.length && !j.aCompteRendu.length && !captures.length;
  return (
    <section className="carte page" aria-label="À ne pas laisser filer">
      <h2>À ne pas laisser filer</h2>
      {j.sansActivite.length > 0 && (
        <>
          <div className="surtitre">Opportunités sans activité</div>
          <ul className="liste">
            {j.sansActivite.map((o) => (
              <li key={o.id}>
                <a href={adresse('opportunites', o.id)}>{o.titre}</a>
                {o.organisation && <span className="sous">{o.organisation}</span>}
              </li>
            ))}
          </ul>
        </>
      )}
      {j.refroidissent.length > 0 && (
        <>
          <div className="surtitre">Relations qui refroidissent</div>
          <ul className="liste">
            {j.refroidissent.map((r) => (
              <li key={r.id}>
                <a href={adresse('entreprises', r.id)}>{r.nom}</a> : {r.jours} jours (rythme{' '}
                {r.rythme})
              </li>
            ))}
          </ul>
        </>
      )}
      {j.aCompteRendu.length > 0 && (
        <>
          <div className="surtitre">Compte rendu à faire</div>
          <ul className="liste">
            {j.aCompteRendu.map((r) => (
              <li key={r.id} className="activite">
                <span className="tache-texte">{r.titre}</span>
                <button aria-label={`Compte rendu : ${r.titre}`} onClick={() => compteRendu(r.id)}>
                  Compte rendu
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {rien && <p>Rien ne presse.</p>}
      <ATraiter captures={captures} ouvrir={ouvrirCapture} />
    </section>
  );
}
