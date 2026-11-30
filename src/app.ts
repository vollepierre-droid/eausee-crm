import Fastify, { type FastifyInstance } from 'fastify';
import type { Config } from './config.js';
import { registerOriginGuard } from './origin-guard.js';

export type AppDeps = { config: Config };

export function buildApp(_deps: AppDeps): FastifyInstance {
  const app = Fastify({ logger: false });
  registerOriginGuard(app);
  app.get('/health', async () => ({ status: 'ok' }));
  return app;
}
