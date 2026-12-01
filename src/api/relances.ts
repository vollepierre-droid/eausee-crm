import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Contexte } from '../connecteurs/hubspot/write.js';
import { conclure, ecarter, reporter } from '../crm/conclure.js';
import { relances } from '../crm/relances.js';
import type { ApiDeps } from './routes.js';

const cle = z.string().min(1).max(200);
const taches = z.array(z.uuid()).max(500);
const conclusion = z.strictObject({
  cle,
  taches,
  canal: z.enum(['email', 'appel']),
  resultat: z.enum(['joint', 'sans_reponse', 'message']).optional(),
  suite: z.number().int().min(0),
});
const report = z.strictObject({ cle, taches, jours: z.number().int().min(1).max(365) });
const ecart = z.strictObject({ cle, empreintes: z.array(z.string().max(200)).min(1).max(500) });

export function registerRelances(
  app: FastifyInstance,
  deps: ApiDeps,
  contexte: () => Promise<Contexte>,
): void {
  const { db, config } = deps;
  const options = () => ({
    maintenant: deps.now(),
    regles: deps.relances,
    proprietaire: config.hubspot.proprietaire,
  });

  const environnement = () => ({ ...options(), reglage: deps.reglage });

  app.get('/api/relances', async () => relances(db, options()));
  app.post('/api/relances/conclure', async (request) => {
    const corps = conclusion.parse(request.body);
    return conclure(await contexte(), environnement(), corps);
  });
  app.post('/api/relances/reporter', async (request) => {
    const corps = report.parse(request.body);
    return reporter(await contexte(), environnement(), corps);
  });
  app.post('/api/relances/ecarter', async (request) =>
    ecarter(db, options(), ecart.parse(request.body)),
  );
}
