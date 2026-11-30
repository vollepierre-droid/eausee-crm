import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createDb } from './db/index.js';
import { migrate } from './db/migrate.js';

const config = loadConfig(process.env);
const base = createDb(config.databaseUrl);
await migrate(base.pool);
const app = buildApp({ config });
await app.listen({ host: config.host, port: config.port });
console.log(`Application sur http://${config.host}:${config.port}`);
