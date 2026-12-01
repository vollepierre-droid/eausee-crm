import { asc } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ErreurDemande } from '../connecteurs/hubspot/write.js';
import {
  ficheContact,
  ficheEntreprise,
  ficheOpportunite,
  listeContacts,
  listeEntreprises,
  listeOpportunites,
} from '../crm/fiches.js';
import { etapes } from '../db/schema.js';
import { identifiant } from './identifiant.js';
import type { ApiDeps } from './routes.js';

const recherche = z.object({ q: z.string().max(200).optional() });

export function registerCrm(app: FastifyInstance, deps: ApiDeps): void {
  const { db } = deps;
  const types = [
    ['entreprises', listeEntreprises, ficheEntreprise],
    ['contacts', listeContacts, ficheContact],
    ['opportunites', listeOpportunites, ficheOpportunite],
  ] as const;
  for (const [nom, liste, fiche] of types) {
    app.get(`/api/${nom}`, async (request) =>
      liste(db, recherche.parse(request.query).q, deps.now()),
    );
    app.get(`/api/${nom}/:id`, async (request) => {
      const r = await fiche(db, identifiant(request.params), deps.now());
      if (!r) throw new ErreurDemande('Fiche inconnue.', 404);
      return r;
    });
  }
  app.get('/api/etapes', async () => db.select().from(etapes).orderBy(asc(etapes.ordre)));
}
