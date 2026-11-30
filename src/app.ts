import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import { registerApi, type ApiDeps } from './api/routes.js';
import type { Config } from './config.js';
import { registerOriginGuard } from './origin-guard.js';

export type AppDeps = { config: Config; webDir?: string } & Partial<Omit<ApiDeps, 'config'>>;

export function buildApp(deps: AppDeps): FastifyInstance {
  const app = Fastify({ logger: false });
  registerOriginGuard(app);
  app.get('/health', async () => ({ status: 'ok' }));
  const { config, db, hubspot = null, synchro = null, now = () => new Date() } = deps;
  if (db) registerApi(app, { config, db, hubspot, synchro, now });
  if (deps.webDir) void app.register(fastifyStatic, { root: deps.webDir });
  return app;
}
