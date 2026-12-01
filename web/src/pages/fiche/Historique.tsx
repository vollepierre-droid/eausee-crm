import { useState, type FormEvent } from 'react';
import type { Fiche } from '../../../../src/crm/lectures.js';
import type { CibleNote } from '../../../../src/connecteurs/hubspot/write.js';
import { date } from '../../format.js';
import type { Ecrire } from './ecriture.js';

const TYPES: Record<string, string> = {
  note: 'Note',
  appel: 'Appel',
  reunion: 'Réunion',
  email: 'Mail',
};

export function Note({ cible, ecrire }: { cible: CibleNote; ecrire: Ecrire }) {
  const [texte, setTexte] = useState('');
  const ajouter = async (e: FormEvent) => {
    e.preventDefault();
    if (await ecrire('/api/notes', 'POST', { cible, texte })) setTexte('');
  };
  return (
    <form className="page" onSubmit={(e) => void ajouter(e)}>
      <label className="champ">
        Nouvelle note
        <textarea rows={3} value={texte} onChange={(e) => setTexte(e.target.value)} />
      </label>
      <div className="ligne">
        <button type="submit" disabled={!texte.trim()}>
          Ajouter la note
        </button>
      </div>
    </form>
  );
}

export function Historique({ historique }: { historique: Fiche['historique'] }) {
  const tries = [...historique].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <section className="carte page">
      <h3>Historique</h3>
      <ul className="liste" aria-label="Historique">
        {tries.map((h) => (
          <li key={h.id}>
            <span className="date">{date(h.at)}</span>{' '}
            <strong>
              {TYPES[h.type] ?? h.type}
              {h.titre ? ` · ${h.titre}` : ''}
            </strong>
            {h.personne && <span className="sous">{h.personne}</span>}
            {h.resume && <div className="texte-libre">{h.resume}</div>}
          </li>
        ))}
      </ul>
      {tries.length === 0 && <p>Aucun échange enregistré.</p>}
    </section>
  );
}
