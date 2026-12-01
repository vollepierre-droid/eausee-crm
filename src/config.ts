import { z } from 'zod';

export type Config = {
  databaseUrl: string;
  host: string;
  port: number;
  realWrites: boolean;
  hubspot: {
    token: string | null;
    pipelineId: string;
    baseLegale: string | null;
    proprietaire: string | null;
  };
  syncIntervalSec: number;
  domaines: string[];
  google: {
    clientId: string | null;
    clientSecret: string | null;
    agendaNom: string;
    intervalSec: number;
  };
  cleChiffrement: string | null;
  planningFichier: string | null;
  relancesFichier: string | null;
  // Number of sales the pilot aims to take part in; never written in the code.
  objectifVentes: number | null;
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
  HUBSPOT_PROPRIETAIRE_ID: texte,
  SYNC_INTERVAL_SECONDS: entier(300),
  DOMAINES: texte,
  GOOGLE_CLIENT_ID: texte,
  GOOGLE_CLIENT_SECRET: texte,
  AGENDA_SECONDAIRE_NOM: texte,
  AGENDA_INTERVAL_SECONDS: entier(180),
  CLE_CHIFFREMENT: texte,
  PLANNING_FICHIER: texte,
  RELANCES_FICHIER: texte,
  OBJECTIF_VENTES: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.coerce.number().int().positive().optional(),
  ),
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
      proprietaire: v.HUBSPOT_PROPRIETAIRE_ID || null,
    },
    syncIntervalSec: v.SYNC_INTERVAL_SECONDS,
    domaines: (v.DOMAINES || DOMAINES)
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean),
    google: {
      clientId: v.GOOGLE_CLIENT_ID || null,
      clientSecret: v.GOOGLE_CLIENT_SECRET || null,
      agendaNom: v.AGENDA_SECONDAIRE_NOM || 'Secrétaire',
      intervalSec: v.AGENDA_INTERVAL_SECONDS,
    },
    cleChiffrement: v.CLE_CHIFFREMENT || null,
    planningFichier: v.PLANNING_FICHIER || null,
    relancesFichier: v.RELANCES_FICHIER || null,
    objectifVentes: v.OBJECTIF_VENTES ?? null,
  };
}
