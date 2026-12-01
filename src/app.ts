import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import { registerApi, type ApiDeps } from './api/routes.js';
import type { Config } from './config.js';
import { registerGoogle } from './connecteurs/google/routes.js';
import { chargerReglage } from './planification/reglage.js';
import { registerOriginGuard } from './origin-guard.js';
import { chargerRelances } from './relances/reglage.js';

export type AppDeps = {
  config: Config;
  webDir?: string;
  fetchGoogle?: typeof fetch;
} & Partial<Omit<ApiDeps, 'config'>>;

export function buildApp(deps: AppDeps): FastifyInstance {
  const app = Fastify({ logger: false });
  registerOriginGuard(app);
  app.get('/health', async () => ({ status: 'ok' }));
  const { config, db, hubspot = null, synchro = null, now = () => new Date() } = deps;
  if (db) {
    const reglage = deps.reglage ?? chargerReglage(config.planningFichier);
    const relances = deps.relances ?? chargerRelances(config.relancesFichier);
    registerApi(app, {
      config,
      db,
      hubspot,
      synchro,
      now,
      agenda: deps.agenda ?? null,
      reglage,
      relances,
      google: deps.google ?? null,
    });
    registerGoogle(app, {
      config,
      db,
      now,
      ...(deps.fetchGoogle ? { fetch: deps.fetchGoogle } : {}),
      apres: () => void deps.agenda?.maintenant(),
    });
  }
  if (deps.webDir) void app.register(fastifyStatic, { root: deps.webDir });
  return app;
}
