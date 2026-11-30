import { buildApp } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig(process.env);
const app = buildApp({ config });
await app.listen({ host: config.host, port: config.port });
console.log(`Application sur http://${config.host}:${config.port}`);
