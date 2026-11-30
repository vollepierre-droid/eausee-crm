import { useState, type FormEvent } from 'react';
import type { Fiche } from '../../../../src/crm/lectures.js';
import type { Ecrire } from './ecriture.js';

export function Champs({
  organisation,
  domaines,
  ecrire,
  signaler,
}: {
  organisation: Fiche['organisation'];
  domaines: string[];
  ecrire: Ecrire;
  signaler(texte: string): void;
}) {
  const serveur = () => ({
    domaine: organisation.domaine ?? '',
    rythme: organisation.rythmeJours?.toString() ?? '',
    action: organisation.prochaineActionSaisie ?? '',
  });
  const [saisie, setSaisie] = useState(serveur);
  const options = [
    ...new Set([...domaines, ...(organisation.domaine ? [organisation.domaine] : [])]),
  ];
  // Only what the pilot changed is written: the rest may have moved in HubSpot meanwhile.
  const envoyer = async (e: FormEvent) => {
    e.preventDefault();
    const avant = serveur();
    const modifies = {
      ...(saisie.domaine !== avant.domaine ? { domaineRelation: saisie.domaine || null } : {}),
      ...(saisie.rythme !== avant.rythme
        ? { rythmeContactJours: saisie.rythme ? Number(saisie.rythme) : null }
        : {}),
      ...(saisie.action !== avant.action ? { prochaineAction: saisie.action || null } : {}),
    };
    if (!Object.keys(modifies).length) return signaler('Aucun changement à enregistrer.');
    await ecrire(`/api/organisations/${organisation.id}`, 'PATCH', modifies);
  };
  return (
    <form className="carte" onSubmit={(e) => void envoyer(e)}>
      <div className="trois">
        <label className="champ">
          Domaine
          <select
            value={saisie.domaine}
            onChange={(e) => setSaisie({ ...saisie, domaine: e.target.value })}
          >
            <option value="">—</option>
            {options.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
        <label className="champ">
          Rythme de contact (jours)
          <input
            type="number"
            min={1}
            step={1}
            value={saisie.rythme}
            onChange={(e) => setSaisie({ ...saisie, rythme: e.target.value })}
          />
        </label>
        <label className="champ">
          Prochaine action
          <input
            placeholder={organisation.prochaineAction.texte ?? ''}
            value={saisie.action}
            onChange={(e) => setSaisie({ ...saisie, action: e.target.value })}
          />
        </label>
      </div>
      <p className="ligne">
        <button type="submit" className="principal">
          Enregistrer
        </button>
      </p>
    </form>
  );
}
