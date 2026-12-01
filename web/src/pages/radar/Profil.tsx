import { useState, type FormEvent } from 'react';
import type { Profil as Donnee } from '../../../../src/crm/suivis.js';
import { api, useDonnees } from '../../api.js';
import { useProfil } from '../../profil.js';

// « Je suis » : who the pilot acts as, and the way to add a profile.
export function Profil() {
  const { donnees, relire } = useDonnees<Donnee[]>('/api/profils');
  const { courant, choisir } = useProfil();
  const [ajout, setAjout] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const creer = async (e: FormEvent) => {
    e.preventDefault();
    if (!ajout?.trim()) return;
    setErreur(null);
    try {
      const p = await api<Donnee>('/api/profils', { method: 'POST', body: { nom: ajout } });
      relire();
      choisir(p.id);
      setAjout(null);
    } catch (x) {
      setErreur((x as Error).message);
    }
  };
  return (
    <div className="profil">
      <label className="ligne">
        <span className="sous">Je suis</span>
        <select
          aria-label="Je suis"
          value={courant ?? ''}
          onChange={(e) => choisir(e.target.value || null)}
        >
          <option value="">Aucun</option>
          {[...(donnees ?? [])]
            .filter((p) => p.actif)
            .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.nom}
              </option>
            ))}
        </select>
      </label>
      {ajout === null ? (
        <button className="nu" onClick={() => setAjout('')}>
          Ajouter un profil
        </button>
      ) : (
        <form className="ligne" onSubmit={(e) => void creer(e)}>
          <input
            aria-label="Nom du profil"
            value={ajout}
            onChange={(e) => setAjout(e.target.value)}
          />
          <button type="submit" disabled={!ajout.trim()}>
            Créer le profil
          </button>
          <button type="button" onClick={() => setAjout(null)}>
            Annuler
          </button>
        </form>
      )}
      {erreur && (
        <span className="bandeau erreur" role="alert">
          {erreur}
        </span>
      )}
    </div>
  );
}
