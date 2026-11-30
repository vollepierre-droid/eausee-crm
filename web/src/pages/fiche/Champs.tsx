import { useState, type FormEvent } from 'react';
import type { Fiche } from '../../../../src/crm/lectures.js';
import type { Ecrire } from './ecriture.js';

export function Champs({
  organisation,
  domaines,
  ecrire,
}: {
  organisation: Fiche['organisation'];
  domaines: string[];
  ecrire: Ecrire;
}) {
  const serveur = () => ({
    domaine: organisation.domaine ?? '',
    rythme: organisation.rythmeJours?.toString() ?? '',
    action: organisation.prochaineAction.texte ?? '',
  });
  const [saisie, setSaisie] = useState(serveur);
  const options = [
    ...new Set([...domaines, ...(organisation.domaine ? [organisation.domaine] : [])]),
  ];
  const envoyer = async (e: FormEvent) => {
    e.preventDefault();
    await ecrire(`/api/organisations/${organisation.id}`, 'PATCH', {
      domaineRelation: saisie.domaine || null,
      rythmeContactJours: saisie.rythme ? Number(saisie.rythme) : null,
      prochaineAction: saisie.action || null,
    });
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
