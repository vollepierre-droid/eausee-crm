import { useSyncExternalStore } from 'react';

const CLE = 'eausee-profil';
// The browser may refuse its storage (private window, blocked data): the choice then lasts
// only for the open page.
const lire = () => {
  try {
    return localStorage.getItem(CLE);
  } catch {
    return null;
  }
};
let courant: string | null = lire();
const abonnes = new Set<() => void>();

export function choisirProfil(id: string | null) {
  courant = id;
  try {
    if (id) localStorage.setItem(CLE, id);
    else localStorage.removeItem(CLE);
  } catch {
    // Kept in memory only.
  }
  abonnes.forEach((f) => f());
}

// « Je suis » : the profile the pilot acts as, shared by every screen.
export function useProfil() {
  const profil = useSyncExternalStore(
    (f) => {
      abonnes.add(f);
      return () => abonnes.delete(f);
    },
    () => courant,
  );
  return { courant: profil, choisir: choisirProfil };
}
