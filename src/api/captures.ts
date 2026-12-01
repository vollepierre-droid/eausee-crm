import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { formulaire } from '../captures/note.js';
import type { Contexte } from '../connecteurs/hubspot/write.js';
import { cocherEngagement } from '../crm/engagements.js';
import { valider } from '../crm/valider.js';
import {
  aTraiter,
  compteRenduOuvert,
  creerCapture,
  ecarterCapture,
  modifierCapture,
} from '../crm/captures.js';
import { demander, expirer } from '../crm/propositions.js';
import type { ApiDeps } from './routes.js';
import { identifiant } from './identifiant.js';

export const TEXTE_MAX = 20_000;
const uuid = z.uuid();
const texte = z.string().max(TEXTE_MAX);
const nouvelle = z.strictObject({
  type: z.enum(['note', 'idee', 'promesse', 'a_faire', 'compte_rendu']),
  texte,
  entrepriseId: uuid.optional(),
  contactId: uuid.optional(),
  rendezVousId: uuid.optional(),
});
const modification = z.strictObject({
  version: z.number().int().positive(),
  texte: texte.optional(),
  entrepriseId: uuid.nullable().optional(),
  brouillon: z.record(z.string(), z.unknown()).nullable().optional(),
});

const validation = z.strictObject({ version: z.number().int().positive(), formulaire });

export function registerCaptures(
  app: FastifyInstance,
  deps: ApiDeps,
  contexte: () => Promise<Contexte>,
): void {
  const { db } = deps;
  app.get('/api/captures', async () => {
    await expirer(db, deps.now());
    return aTraiter(db);
  });
  app.post('/api/captures/:id/proposer', async (request) =>
    demander(db, identifiant(request.params), deps.now()),
  );
  app.post('/api/captures', async (request) =>
    creerCapture(db, deps.now(), nouvelle.parse(request.body)),
  );
  app.patch('/api/captures/:id', async (request) =>
    modifierCapture(db, identifiant(request.params), modification.parse(request.body)),
  );
  app.post('/api/captures/:id/ecarter', async (request) =>
    ecarterCapture(db, identifiant(request.params), deps.now()),
  );
  app.post('/api/captures/:id/valider', async (request) => {
    const corps = validation.parse(request.body);
    return valider(
      await contexte(),
      { maintenant: deps.now(), reglage: deps.reglage },
      identifiant(request.params),
      corps,
    );
  });
  app.post('/api/engagements/:id/fait', async (request) => {
    const { fait } = z.strictObject({ fait: z.boolean() }).parse(request.body);
    return cocherEngagement(db, contexte, identifiant(request.params), {
      fait,
      maintenant: deps.now(),
    });
  });
  app.get('/api/rendez-vous/:id/compte-rendu', async (request, reply) => {
    await expirer(db, deps.now());
    const r = await compteRenduOuvert(db, identifiant(request.params));
    return reply.type('application/json').send(JSON.stringify(r));
  });
}
