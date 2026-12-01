import { useState, type FormEvent } from 'react';
import type { Ecrire } from './ecriture.js';

export type Valeurs = {
  domaine: string;
  rythme: string;
  action: string;
  fonction?: string;
  email?: string;
  telephone?: string;
};
const NOMS: Record<keyof Valeurs, string> = {
  domaine: 'domaineRelation',
  rythme: 'rythmeContactJours',
  action: 'prochaineAction',
  fonction: 'fonction',
  email: 'email',
  telephone: 'telephone',
};
const COORDONNEES = [
  ['fonction', 'Fonction', 'text'],
  ['email', 'E-mail', 'email'],
  ['telephone', 'Téléphone', 'tel'],
] as const;

// The editable fields of a company or a contact.
export function Champs({
  chemin,
  serveur,
  suggestion,
  domaines,
  ecrire,
  signaler,
}: {
  chemin: string;
  serveur: Valeurs;
  suggestion: string;
  domaines: string[];
  ecrire: Ecrire;
  signaler(texte: string): void;
}) {
  const [saisie, setSaisie] = useState(serveur);
  const options = [...new Set([...domaines, ...(serveur.domaine ? [serveur.domaine] : [])])];
  const changer = (cle: keyof Valeurs, valeur: string) => setSaisie({ ...saisie, [cle]: valeur });
  // Only what the pilot changed is written: the rest may have moved in HubSpot meanwhile.
  const envoyer = async (e: FormEvent) => {
    e.preventDefault();
    const modifies = Object.fromEntries(
      (Object.keys(saisie) as (keyof Valeurs)[])
        .filter((cle) => saisie[cle] !== serveur[cle])
        .map((cle) => [
          NOMS[cle],
          cle === 'rythme' && saisie.rythme ? Number(saisie.rythme) : saisie[cle] || null,
        ]),
    );
    if (!Object.keys(modifies).length) return signaler('Aucun changement à enregistrer.');
    await ecrire(chemin, 'PATCH', modifies);
  };
  return (
    <form className="page" onSubmit={(e) => void envoyer(e)}>
      <div className="trois">
        {serveur.fonction !== undefined &&
          COORDONNEES.map(([cle, nom, type]) => (
            <label key={cle} className="champ">
              {nom}
              <input
                type={type}
                value={saisie[cle]}
                onChange={(e) => changer(cle, e.target.value)}
              />
            </label>
          ))}
        <label className="champ">
          Domaine
          <select value={saisie.domaine} onChange={(e) => changer('domaine', e.target.value)}>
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
            onChange={(e) => changer('rythme', e.target.value)}
          />
        </label>
        <label className="champ">
          Prochaine action
          <input
            placeholder={suggestion}
            value={saisie.action}
            onChange={(e) => changer('action', e.target.value)}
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
