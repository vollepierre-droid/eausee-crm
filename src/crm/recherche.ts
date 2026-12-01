import type { Db } from '../db/index.js';
import * as s from '../db/schema.js';
import { sansAccents } from './doublons.js';

export type Resultat = {
  type: 'entreprise' | 'contact' | 'affaire';
  id: string;
  nom: string;
  detail: string;
};
const MAX = 8;
const parNom = (a: Resultat, b: Resultat) => a.nom.localeCompare(b.nom, 'fr');

export async function rechercher(db: Db, q: string): Promise<Resultat[]> {
  const cherche = sansAccents(q);
  if (cherche.length < 2) return [];
  const [entreprises, contacts, adresses, affaires] = await Promise.all([
    db.select().from(s.entreprises),
    db.select().from(s.contacts),
    db.select().from(s.contactEmails),
    db.select().from(s.opportunites),
  ]);
  const noms = new Map(entreprises.map((e) => [e.id, e.nom]));
  const contient = (...textes: (string | null)[]) =>
    textes.some((x) => x !== null && sansAccents(x).includes(cherche));
  const trouvees: Resultat[][] = [
    entreprises
      .filter((e) => contient(e.nom))
      .map((e) => ({ type: 'entreprise', id: e.id, nom: e.nom, detail: e.ville ?? '' })),
    contacts
      .filter((c) =>
        contient(
          c.nom,
          c.email,
          ...adresses.filter((a) => a.contactId === c.id).map((a) => a.email),
        ),
      )
      .map((c) => ({
        type: 'contact',
        id: c.id,
        nom: c.nom,
        detail: noms.get(c.entrepriseId ?? '') ?? c.email ?? '',
      })),
    affaires
      .filter((a) => contient(a.titre))
      .map((a) => ({
        type: 'affaire',
        id: a.id,
        nom: a.titre,
        detail: noms.get(a.entrepriseId ?? '') ?? '',
      })),
  ];
  return trouvees.flatMap((liste) => liste.sort(parNom)).slice(0, MAX);
}
