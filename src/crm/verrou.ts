import { eq } from 'drizzle-orm';
import type { Config } from '../config.js';
import type { Db } from '../db/index.js';
import { reglages } from '../db/schema.js';

const CLE = 'ecritures_reelles';

export type Verrous = { serveur: boolean; reglage: boolean; reelles: boolean };

// Two locks: the server variable and a setting switched on from the screen.
export async function ecrituresReelles(db: Db, config: Config): Promise<Verrous> {
  const [ligne] = await db.select().from(reglages).where(eq(reglages.cle, CLE));
  const reglage = ligne?.valeur === true;
  return { serveur: config.realWrites, reglage, reelles: config.realWrites && reglage };
}

export async function reglerEcritures(db: Db, actif: boolean): Promise<void> {
  await db
    .insert(reglages)
    .values({ cle: CLE, valeur: actif })
    .onConflictDoUpdate({ target: reglages.cle, set: { valeur: actif } });
}
