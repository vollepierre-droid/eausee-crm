import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { etatExecutant, prendre, rendre } from '../crm/propositions.js';
import type { ApiDeps } from './routes.js';

const retour = z.strictObject({
  id: z.uuid(),
  version: z.number().int().positive(),
  proposition: z.unknown().optional(),
  erreur: z.string().max(500).optional(),
});

// Called by the program running on the same Mac, outside the container.
export function registerExecutant(app: FastifyInstance, deps: ApiDeps): void {
  const { db } = deps;
  app.post('/api/executant/prendre', async (_request, reply) => {
    const d = await prendre(db, deps.now());
    return reply.type('application/json').send(JSON.stringify(d));
  });
  app.post('/api/executant/rendre', async (request) =>
    rendre(db, deps.now(), retour.parse(request.body)),
  );
  app.get('/api/executant', async () => etatExecutant(db, deps.now()));
}
