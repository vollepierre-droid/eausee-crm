import { useState, type FormEvent } from 'react';
import type { Ecrire } from './ecriture.js';

const VIDE = { prenom: '', nom: '', email: '' };

export function AjoutPersonne({ entrepriseId, ecrire }: { entrepriseId: string; ecrire: Ecrire }) {
  const [ajout, setAjout] = useState<typeof VIDE | null>(null);
  const [occupe, setOccupe] = useState(false);
  const creer = async (e: FormEvent) => {
    e.preventDefault();
    if (!ajout || occupe) return;
    setOccupe(true);
    const fait = await ecrire('/api/contacts', 'POST', {
      entrepriseId,
      prenom: ajout.prenom,
      nom: ajout.nom,
      champs: ajout.email ? { email: ajout.email } : {},
    });
    setOccupe(false);
    if (fait) setAjout(null);
  };
  if (!ajout) return <button onClick={() => setAjout(VIDE)}>Ajouter une personne</button>;
  const champ = (cle: keyof typeof VIDE, libelle: string) => (
    <label className="champ">
      {libelle}
      <input
        type={cle === 'email' ? 'email' : 'text'}
        value={ajout[cle]}
        onChange={(e) => setAjout({ ...ajout, [cle]: e.target.value })}
      />
    </label>
  );
  return (
    <form className="page" onSubmit={(e) => void creer(e)}>
      {champ('prenom', 'Prénom')}
      {champ('nom', 'Nom')}
      {champ('email', 'E-mail')}
      <div className="ligne">
        <button
          type="submit"
          className="principal"
          disabled={occupe || !`${ajout.prenom}${ajout.nom}`.trim()}
        >
          Créer le contact
        </button>
        <button type="button" onClick={() => setAjout(null)}>
          Annuler
        </button>
      </div>
    </form>
  );
}
