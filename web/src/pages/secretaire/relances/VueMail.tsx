import type { ActionPreparee } from '../../../../../src/crm/relances.js';

export type Texte = { objet: string; corps: string };

export function VueMail({
  action,
  texte,
  changer,
}: {
  action: ActionPreparee;
  texte: Texte;
  changer: (t: Texte) => void;
}) {
  const adresse = action.contact?.email;
  return (
    <>
      <div>
        <span className="sous">À</span> <strong>{adresse ?? '—'}</strong>
      </div>
      {!adresse && <p className="bandeau">Pas d’adresse : aucun brouillon possible.</p>}
      <label className="seq-champ">
        Objet
        <input value={texte.objet} onChange={(e) => changer({ ...texte, objet: e.target.value })} />
      </label>
      <label className="seq-champ">
        Mail préparé
        <textarea
          rows={10}
          value={texte.corps}
          onChange={(e) => changer({ ...texte, corps: e.target.value })}
        />
      </label>
    </>
  );
}
