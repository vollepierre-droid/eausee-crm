import { useState, type FormEvent } from 'react';
import { annonceEcriture, api } from '../../api.js';
import { TYPES } from '../agenda/commun.js';
import { instantParis } from '../agenda/dates.js';

const HEURE = 9 * 60 + 30;
export type CiblesActivite = {
  entrepriseId?: string;
  contactId?: string;
  opportuniteId?: string;
};

// `apres` follows a real write only: after an error or a simulation the form keeps its text.
export function FormulaireActivite({
  jour,
  cibles,
  apres,
  annuler,
}: {
  jour: string;
  cibles: CiblesActivite;
  apres(): void;
  annuler(): void;
}) {
  const [saisie, setSaisie] = useState({ titre: '', type: 'tache', jour });
  const [message, setMessage] = useState<{ texte: string; erreur: boolean } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const envoyer = async (e: FormEvent) => {
    e.preventDefault();
    if (occupe) return;
    setOccupe(true);
    setMessage(null);
    try {
      const r = await api<{ simulation: boolean }>('/api/taches', {
        method: 'POST',
        body: {
          titre: saisie.titre,
          type: saisie.type,
          echeance: instantParis(saisie.jour, HEURE).toISOString(),
          ...cibles,
        },
      });
      if (!r.simulation) return apres();
      setMessage({ texte: annonceEcriture(r), erreur: false });
    } catch (x) {
      setMessage({ texte: (x as Error).message, erreur: true });
    } finally {
      setOccupe(false);
    }
  };
  return (
    <form className="carte ligne" onSubmit={(e) => void envoyer(e)}>
      <label className="champ">
        Sujet
        <input
          value={saisie.titre}
          onChange={(e) => setSaisie({ ...saisie, titre: e.target.value })}
        />
      </label>
      <label className="champ">
        Type
        <select
          value={saisie.type}
          onChange={(e) => setSaisie({ ...saisie, type: e.target.value })}
        >
          {Object.entries(TYPES).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <label className="champ">
        Jour
        <input
          type="date"
          value={saisie.jour}
          onChange={(e) => setSaisie({ ...saisie, jour: e.target.value })}
        />
      </label>
      <button
        type="submit"
        className="principal"
        disabled={occupe || !saisie.titre.trim() || !saisie.jour}
      >
        Ajouter
      </button>
      <button type="button" onClick={annuler}>
        Annuler
      </button>
      {message && (
        <p
          className={message.erreur ? 'bandeau erreur' : 'bandeau'}
          role={message.erreur ? 'alert' : 'status'}
        >
          {message.texte}
        </p>
      )}
    </form>
  );
}
