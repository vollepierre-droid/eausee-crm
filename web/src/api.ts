import { useCallback, useEffect, useState } from 'react';

export async function api<T>(
  chemin: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const reponse = await fetch(chemin, {
    method: init.method ?? 'GET',
    ...(init.body === undefined
      ? {}
      : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(init.body) }),
  }).catch(() => {
    throw new Error('Application injoignable.');
  });
  const corps = (await reponse.json().catch(() => null)) as unknown;
  if (!reponse.ok) {
    const message = (corps as { error?: string } | null)?.error ?? `Erreur ${reponse.status}`;
    throw Object.assign(new Error(message), { statut: reponse.status });
  }
  return corps as T;
}

// Keeps the last data read when a refresh fails: the screen never goes blank on an outage.
export function useDonnees<T>(chemin: string | null) {
  const [etat, setEtat] = useState<{
    chemin: string | null;
    donnees: T | null;
    erreur: string | null;
  }>({ chemin, donnees: null, erreur: null });
  const [tour, setTour] = useState(0);
  const relire = useCallback(() => setTour((t) => t + 1), []);
  useEffect(() => {
    if (chemin === null) return;
    let actif = true;
    api<T>(chemin).then(
      (donnees) => actif && setEtat({ chemin, donnees, erreur: null }),
      (e: Error) =>
        actif &&
        setEtat((p) => ({
          chemin,
          donnees: p.chemin === chemin ? p.donnees : null,
          erreur: e.message,
        })),
    );
    return () => {
      actif = false;
    };
  }, [chemin, tour]);
  // Data of a previous address is never shown for the new one.
  const courant = etat.chemin === chemin;
  return { donnees: courant ? etat.donnees : null, erreur: courant ? etat.erreur : null, relire };
}

export const annonceEcriture = (r: { simulation: boolean }) =>
  r.simulation ? 'Simulation : rien n’a été écrit dans HubSpot.' : 'Enregistré dans HubSpot.';
