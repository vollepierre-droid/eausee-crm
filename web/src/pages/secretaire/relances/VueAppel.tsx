import type { ActionPreparee } from '../../../../../src/crm/relances.js';

export type Resultat = 'joint' | 'sans_reponse' | 'message';

export function VueAppel({
  action,
  resultat,
  changer,
}: {
  action: ActionPreparee;
  resultat: Resultat;
  changer: (r: Resultat) => void;
}) {
  const telephone = action.contact?.telephone;
  return (
    <>
      <dl className="seq-fiche">
        <dt>Objectif</dt>
        <dd>{action.appel.objectif}</dd>
        <dt>Pour ouvrir</dt>
        <dd>{action.appel.ouverture}</dd>
        <dt>Questions</dt>
        <dd>
          {action.appel.questions.map((q) => (
            <div key={q}>{q}</div>
          ))}
        </dd>
        <dt>Téléphone</dt>
        <dd className="date">{telephone ?? 'Pas de numéro connu.'}</dd>
      </dl>
      <label className="seq-champ">
        Résultat de l’appel
        <select value={resultat} onChange={(e) => changer(e.target.value as Resultat)}>
          <option value="joint">Joint, échange fait</option>
          <option value="sans_reponse">Pas de réponse</option>
          <option value="message">Message laissé</option>
        </select>
      </label>
    </>
  );
}
