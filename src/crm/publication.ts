import { eq } from 'drizzle-orm';
import type { Config } from '../config.js';
import type { GoogleClient } from '../connecteurs/google/client.js';
import { ecrireBlocs } from '../connecteurs/google/ecriture.js';
import type { Db } from '../db/index.js';
import { reglages } from '../db/schema.js';
import type { Reglage } from '../planification/reglage.js';
import { minutesParis } from '../planification/temps.js';
import { journee } from './journee.js';
import { ecrituresReelles } from './verrou.js';

export const ERREUR_BLOCS = 'blocs_erreur';

// Sends today's plan to the separate calendar. A failure is kept to be shown on screen.
export async function publierBlocs(
  db: Db,
  client: GoogleClient,
  e: { config: Config; reglage: Reglage; maintenant: Date },
): Promise<void> {
  const { reelles } = await ecrituresReelles(db, e.config);
  if (!reelles) return;
  try {
    const j = await journee(db, { maintenant: e.maintenant, reglage: e.reglage });
    await ecrireBlocs(db, client, {
      jour: j.jour,
      blocs: j.elements
        .filter((x) => x.genre === 'bloc')
        .map((x) => ({
          tacheId: x.id!,
          titre: x.titre,
          debut: minutesParis(new Date(x.debut)),
          fin: minutesParis(new Date(x.fin)),
        })),
      nom: e.config.google.agendaNom,
      reel: true,
      maintenant: e.maintenant,
    });
    await db.delete(reglages).where(eq(reglages.cle, ERREUR_BLOCS));
  } catch (error) {
    const valeur = error instanceof Error ? error.message : String(error);
    await db
      .insert(reglages)
      .values({ cle: ERREUR_BLOCS, valeur })
      .onConflictDoUpdate({ target: reglages.cle, set: { valeur } });
  }
}
