import type { GoogleClient } from '../connecteurs/google/client.js';
import { adresseValide, derniersMails, type Mail } from '../connecteurs/google/gmail.js';
import { ErreurDemande } from '../connecteurs/hubspot/write.js';
import type { Db } from '../db/index.js';
import { autour } from './lectures.js';
import { jourParis } from './regles.js';
import { file, type Options } from './relances.js';

export type ContexteAction = {
  historique: { date: string; type: string; texte: string }[];
  mails: Mail[] | null;
  erreurMails: string | null;
};

// What to reread before writing or calling. Mails are fetched on demand and never stored.
export async function contexteAction(
  db: Db,
  google: GoogleClient | null,
  e: Options,
  cle: string,
): Promise<ContexteAction> {
  const { actions, tables } = await file(db, e);
  const action = actions.find((a) => a.cle === cle);
  if (!action) throw new ErreurDemande('Cette action a changé : rechargez la file.', 409);
  const activites = action.entrepriseId
    ? autour(tables, action.entrepriseId).activites
    : tables.activites
        .filter((a) => action.contactId && a.contactId === action.contactId)
        .sort((a, b) => b.at.getTime() - a.at.getTime());
  const historique = activites
    .filter((a) => a.at <= e.maintenant && (a.resume || a.titre))
    .slice(0, 5)
    .map((a) => ({ date: jourParis(a.at), type: a.type, texte: (a.resume || a.titre)! }));
  const adresse = action.contact?.email;
  const sans = (erreurMails: string | null) => ({ historique, mails: null, erreurMails });
  if (!adresse || !adresseValide(adresse)) return sans(null);
  if (!google) return sans('Google n’est pas connecté.');
  try {
    return { historique, mails: await derniersMails(google, adresse), erreurMails: null };
  } catch (error) {
    return sans(error instanceof Error ? error.message : String(error));
  }
}
