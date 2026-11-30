import { loadConfig } from './config.js';
import { createHubspotClient } from './connecteurs/hubspot/client.js';
import { preparerProprietes } from './connecteurs/hubspot/proprietes.js';
import { ecrituresReelles } from './crm/verrou.js';
import { createDb } from './db/index.js';
import { migrate } from './db/migrate.js';

const COMMANDE = 'hubspot:proprietes';

async function main() {
  if (process.argv[2] !== COMMANDE) {
    console.log(`Commandes : ${COMMANDE}`);
    process.exitCode = 1;
    return;
  }
  const config = loadConfig(process.env);
  if (!config.hubspot.token) throw new Error('HUBSPOT_ACCESS_TOKEN est vide.');
  const base = createDb(config.databaseUrl);
  try {
    await migrate(base.pool);
    const { reelles } = await ecrituresReelles(base.db, config);
    const r = await preparerProprietes(createHubspotClient(config.hubspot.token), {
      domaines: config.domaines,
      baseLegale: config.hubspot.baseLegale,
      reel: reelles,
    });
    console.log(`Déjà présentes : ${r.presentes.join(', ') || 'aucune'}`);
    console.log(
      reelles
        ? `Créées : ${r.creees.join(', ') || 'aucune'}`
        : `À créer (rien n’est écrit, verrous fermés) : ${r.aCreer.join(', ') || 'aucune'}`,
    );
  } finally {
    await base.close();
  }
}

await main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
