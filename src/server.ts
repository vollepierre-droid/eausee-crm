import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { syncAgenda } from './connecteurs/google/agenda.js';
import { createGoogleClient } from './connecteurs/google/client.js';
import { aUnJeton, lireJeton } from './connecteurs/google/jetons.js';
import { createHubspotClient } from './connecteurs/hubspot/client.js';
import { demarrerPlanificateur } from './connecteurs/hubspot/planificateur.js';
import { syncHubspot } from './connecteurs/hubspot/sync.js';
import { publierBlocs } from './crm/publication.js';
import { createDb } from './db/index.js';
import { migrate } from './db/migrate.js';
import { chargerReglage } from './planification/reglage.js';
import { chargerRelances } from './relances/reglage.js';

const config = loadConfig(process.env);
const base = createDb(config.databaseUrl);
await migrate(base.pool);

const hubspot = config.hubspot.token ? createHubspotClient(config.hubspot.token) : null;
const synchro = hubspot
  ? demarrerPlanificateur(config.syncIntervalSec, async () => {
      const r = await syncHubspot(base.db, hubspot, { pipelineId: config.hubspot.pipelineId });
      // Counts only: logs never carry record contents.
      console.log(
        `HubSpot : ${r.lus} lues, ${r.crees} créées, ${r.maj} modifiées, ${r.erreurs.length} erreurs`,
      );
    })
  : null;

// Read at start: a wrong file stops the application with a clear message.
const reglage = chargerReglage(config.planningFichier);
const relances = chargerRelances(config.relancesFichier);
const { clientId, clientSecret, intervalSec } = config.google;
const cle = config.cleChiffrement;
let agenda = null;
let google = null;
if (clientId && clientSecret && cle) {
  const client = createGoogleClient({
    clientId,
    clientSecret,
    lireRafraichissement: () => lireJeton(base.db, cle),
  });
  google = client;
  agenda = demarrerPlanificateur(intervalSec, async () => {
    if (!(await aUnJeton(base.db))) return;
    const r = await syncAgenda(base.db, client);
    console.log(`Google Agenda : ${r.lus} lus, ${r.erreurs.length} erreurs`);
  });
  demarrerPlanificateur(60, async () => {
    if (!(await aUnJeton(base.db))) return;
    await publierBlocs(base.db, client, { config, reglage, maintenant: new Date() });
  });
}

// Present once built (dist/web); in development Vite serves the interface.
const web = fileURLToPath(new URL('./web', import.meta.url));
const app = buildApp({
  config,
  db: base.db,
  hubspot,
  synchro,
  agenda,
  google,
  reglage,
  relances,
  ...(existsSync(web) ? { webDir: web } : {}),
});
await app.listen({ host: config.host, port: config.port });
console.log(`Application sur http://${config.host}:${config.port}`);
