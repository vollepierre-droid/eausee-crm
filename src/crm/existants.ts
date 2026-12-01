import type { Db } from '../db/index.js';
import * as s from '../db/schema.js';
import { domaineDe, sansAccents } from './doublons.js';
import type { Ref } from './fiches.js';
import type { Resultat } from './recherche.js';

export type Saisie = {
  type: Resultat['type'];
  nom?: string | undefined;
  site?: string | undefined;
  email?: string | undefined;
};

// Records already there under the same name, site or address: shown before creating.
export async function doublonsPossibles(db: Db, e: Saisie): Promise<Resultat[]> {
  const nom = sansAccents(e.nom ?? '');
  const memeNom = (autre: string) => nom !== '' && sansAccents(autre) === nom;
  if (e.type === 'entreprise') {
    const domaine = domaineDe(e.site ?? '');
    return (await db.select().from(s.entreprises))
      .filter((x) => memeNom(x.nom) || (domaine !== null && domaineDe(x.domaine ?? '') === domaine))
      .map((x) => ({ type: 'entreprise', id: x.id, nom: x.nom, detail: x.ville ?? '' }));
  }
  if (e.type === 'affaire') {
    return (await db.select().from(s.opportunites))
      .filter((x) => memeNom(x.titre))
      .map((x) => ({ type: 'affaire', id: x.id, nom: x.titre, detail: '' }));
  }
  const email = (e.email ?? '').trim().toLowerCase();
  const [contacts, adresses] = await Promise.all([
    db.select().from(s.contacts),
    db.select().from(s.contactEmails),
  ]);
  const porteurs = new Set(
    email
      ? [
          ...adresses.filter((a) => a.email.toLowerCase() === email).map((a) => a.contactId),
          ...contacts.filter((c) => c.email?.toLowerCase() === email).map((c) => c.id),
        ]
      : [],
  );
  return contacts
    .filter((c) => memeNom(c.nom) || porteurs.has(c.id))
    .map((c) => ({ type: 'contact', id: c.id, nom: c.nom, detail: c.email ?? '' }));
}

export async function entreprisePourAdresse(
  db: Db,
  email: string,
): Promise<{ entreprise: Ref | null; domaine: string | null }> {
  const domaine = email.includes('@') ? domaineDe(email) : null;
  if (!domaine) return { entreprise: null, domaine: null };
  const [trouvee] = (await db.select().from(s.entreprises))
    .filter((x) => domaineDe(x.domaine ?? '') === domaine)
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  return {
    entreprise: trouvee ? { id: trouvee.id, nom: trouvee.nom } : null,
    domaine,
  };
}
