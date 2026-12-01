import type { ContexteAction } from '../../../../../src/crm/contexte.js';
import type { ActionPreparee } from '../../../../../src/crm/relances.js';
import { useDonnees } from '../../../api.js';
import { Chargement } from '../../commun.js';
import { jourLong } from '../temps.js';

export function Contexte({ action }: { action: ActionPreparee }) {
  const { donnees, erreur } = useDonnees<ContexteAction>(
    `/api/relances/contexte?cle=${encodeURIComponent(action.cle)}`,
  );
  const c = action.contact;
  return (
    <section className="seq-contexte" aria-label="Contexte">
      <strong>Pour vous remettre dans le contexte</strong>
      <div>{[c?.nom, c?.telephone, c?.email].filter(Boolean).join(' · ') || 'Aucun contact.'}</div>
      {!donnees && <Chargement erreur={erreur} />}
      {donnees?.historique.map((h, i) => (
        <div key={i} className="seq-evenement">
          <span className="date">{jourLong(h.date)}</span>
          <div className="texte-libre">{h.texte}</div>
        </div>
      ))}
      {donnees && !donnees.historique.length && <p>Aucun échange enregistré.</p>}
      {donnees?.mails && donnees.mails.length > 0 && (
        <>
          <div className="surtitre">Derniers mails</div>
          {donnees.mails.map((m, i) => (
            <div key={i} className="seq-evenement">
              <span className="date">{jourLong(m.date)}</span> {m.de}
              <div>
                <strong>{m.objet}</strong>
              </div>
              <div className="sous">{m.extrait}</div>
            </div>
          ))}
        </>
      )}
      {donnees?.erreurMails && (
        <p className="bandeau erreur">
          <span>{donnees.erreurMails}</span> <a href="/api/google/connexion">Reconnecter Google</a>
        </p>
      )}
    </section>
  );
}
