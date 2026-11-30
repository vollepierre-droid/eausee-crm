import { useState } from 'react';
import { annonceEcriture, api } from '../../api.js';

export type Ecrire = (chemin: string, method: 'POST' | 'PATCH', body: unknown) => Promise<boolean>;

// One write, one message. Resolves to false on error, so the form keeps what was typed.
export function useEcriture(apres: () => void) {
  const [message, setMessage] = useState<{ texte: string; erreur: boolean } | null>(null);
  const ecrire: Ecrire = async (chemin, method, body) => {
    setMessage(null);
    try {
      const r = await api<{ simulation: boolean }>(chemin, { method, body });
      setMessage({ texte: annonceEcriture(r), erreur: false });
      apres();
      return true;
    } catch (e) {
      setMessage({ texte: (e as Error).message, erreur: true });
      return false;
    }
  };
  return { message, ecrire };
}
