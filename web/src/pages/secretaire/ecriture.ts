import { useRef, useState } from 'react';
import { annonceEcriture, api } from '../../api.js';

export type Message = { texte: string; erreur: boolean } | null;
type Retour = { simulation: boolean };

// One write at a time: a double press must not send twice.
export function useActions(relire: () => void) {
  const [message, setMessage] = useState<Message>(null);
  const occupe = useRef(false);
  const seul = async (action: () => Promise<Message>) => {
    if (occupe.current) return;
    occupe.current = true;
    setMessage(null);
    try {
      setMessage(await action());
      relire();
    } catch (e) {
      setMessage({ texte: (e as Error).message, erreur: true });
    } finally {
      occupe.current = false;
    }
  };
  const envoyer = (chemin: string, body: unknown = {}) =>
    seul(async () => ({
      texte: annonceEcriture(await api<Retour>(chemin, { method: 'POST', body })),
      erreur: false,
    }));
  const reporterTout = (ids: string[]) =>
    seul(async () => {
      let faits = 0;
      let echecs = 0;
      let simulation = false;
      for (const id of ids) {
        try {
          const r = await api<Retour>(`/api/taches/${id}/reporter`, { method: 'POST', body: {} });
          if (r.simulation) simulation = true;
          else faits += 1;
        } catch {
          echecs += 1;
        }
      }
      if (simulation) return { texte: annonceEcriture({ simulation }), erreur: false };
      return {
        texte: `${faits} tâche(s) reportée(s)${echecs ? `, ${echecs} en échec` : ''}.`,
        erreur: echecs > 0,
      };
    });
  return {
    message,
    seul,
    fait: (id: string) => envoyer(`/api/taches/${id}/fait`),
    reporter: (id: string) => envoyer(`/api/taches/${id}/reporter`),
    reporterTout,
  };
}
export type Actions = ReturnType<typeof useActions>;
