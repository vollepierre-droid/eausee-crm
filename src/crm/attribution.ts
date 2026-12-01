export type Attribution = {
  apporteur: string | null;
  gestionnaire: string | null;
  // The brought-by comes from the contact or the company, not from the record itself.
  herite: boolean;
};

// The record's own value wins; the brought-by is inherited, the manager never is.
export function attribution(f: {
  propre: { apporteur: string | null; gestionnaire: string | null };
  contact?: string | null;
  entreprise?: string | null;
}): Attribution {
  const apporteur = f.propre.apporteur ?? f.contact ?? f.entreprise ?? null;
  return {
    apporteur,
    gestionnaire: f.propre.gestionnaire,
    herite: f.propre.apporteur === null && apporteur !== null,
  };
}

// A won sale counts for a profile that brought it or manages it, once.
export function venteComptee(
  e: { clos: 'gagne' | 'perdu' | null; apporteur: string | null; gestionnaire: string | null },
  profil: string,
): boolean {
  return (
    profil !== '' && e.clos === 'gagne' && (e.apporteur === profil || e.gestionnaire === profil)
  );
}
