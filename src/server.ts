import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createHubspotClient } from './connecteurs/hubspot/client.js';
import { demarrerPlanificateur } from './connecteurs/hubspot/planificateur.js';
import { syncHubspot } from './connecteurs/hubspot/sync.js';
import { createDb } from './db/index.js';
import { migrate } from './db/migrate.js';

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

// Present once built (dist/web); in development Vite serves the interface.
const web = fileURLToPath(new URL('./web', import.meta.url));
const app = buildApp({
  config,
  db: base.db,
  hubspot,
  synchro,
  ...(existsSync(web) ? { webDir: web } : {}),
});
await app.listen({ host: config.host, port: config.port });
console.log(`Application sur http://${config.host}:${config.port}`);
