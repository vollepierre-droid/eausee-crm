import { useState } from 'react';
import { annonceEcriture, api } from '../../api.js';

export type Ecrire = (chemin: string, method: 'POST' | 'PATCH', body: unknown) => Promise<boolean>;

// One write, one message. Resolves to true only when something was really written, so a form
// keeps what was typed after an error or a simulation.
export function useEcriture(apres: () => void) {
  const [message, setMessage] = useState<{ texte: string; erreur: boolean } | null>(null);
  const ecrire: Ecrire = async (chemin, method, body) => {
    setMessage(null);
    try {
      const r = await api<{ simulation: boolean }>(chemin, { method, body });
      setMessage({ texte: annonceEcriture(r), erreur: false });
      apres();
      return !r.simulation;
    } catch (e) {
      setMessage({ texte: (e as Error).message, erreur: true });
      return false;
    }
  };
  const signaler = (texte: string) => setMessage({ texte, erreur: false });
  return { message, ecrire, signaler };
}
