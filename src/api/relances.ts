import type { FastifyInstance } from 'fastify';
import { relances } from '../crm/relances.js';
import type { ApiDeps } from './routes.js';

export function registerRelances(app: FastifyInstance, deps: ApiDeps): void {
  const { db, config } = deps;
  const options = () => ({
    maintenant: deps.now(),
    regles: deps.relances,
    proprietaire: config.hubspot.proprietaire,
  });

  app.get('/api/relances', async () => relances(db, options()));
}
