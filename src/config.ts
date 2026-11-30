import { z } from 'zod';

export type Config = {
  databaseUrl: string;
  host: string;
  port: number;
  realWrites: boolean;
  hubspot: { token: string | null; pipelineId: string; baseLegale: string | null };
  syncIntervalSec: number;
  domaines: string[];
};

const DOMAINES = 'Commercial,Financement,R&D,Communication,Administratif,Personnel';

// An empty variable in .env means « not set ».
const texte = z.string().trim().optional();
const entier = (defaut: number) =>
  z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.coerce.number().int().positive().default(defaut),
  );

const schema = z.object({
  DATABASE_URL: z.string().trim().min(1),
  HOST: texte,
  APP_PORT: entier(4600),
  REAL_WRITES: z.string().optional(),
  HUBSPOT_ACCESS_TOKEN: texte,
  HUBSPOT_PIPELINE_ID: texte,
  HUBSPOT_BASE_LEGALE: texte,
  SYNC_INTERVAL_SECONDS: entier(300),
  DOMAINES: texte,
});

export function loadConfig(env: Record<string, string | undefined>): Config {
  const lu = schema.safeParse(env);
  if (!lu.success) {
    const noms = [...new Set(lu.error.issues.map((i) => i.path.join('.')))].join(', ');
    throw new Error(`Configuration invalide ou manquante : ${noms}`);
  }
  const v = lu.data;
  return {
    databaseUrl: v.DATABASE_URL,
    host: v.HOST || '127.0.0.1',
    port: v.APP_PORT,
    // Only the exact word opens the server lock.
    realWrites: v.REAL_WRITES === 'on',
    hubspot: {
      token: v.HUBSPOT_ACCESS_TOKEN || null,
      pipelineId: v.HUBSPOT_PIPELINE_ID || 'default',
      baseLegale: v.HUBSPOT_BASE_LEGALE || null,
    },
    syncIntervalSec: v.SYNC_INTERVAL_SECONDS,
    domaines: (v.DOMAINES || DOMAINES)
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean),
  };
}
