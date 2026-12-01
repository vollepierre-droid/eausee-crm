import { asc } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ErreurDemande } from '../connecteurs/hubspot/write.js';
import { accueil } from '../crm/accueil.js';
import { contributions } from '../crm/contributions.js';
import { activites } from '../crm/activites.js';
import { doublonsPossibles, entreprisePourAdresse } from '../crm/existants.js';
import {
  ficheContact,
  ficheEntreprise,
  ficheOpportunite,
  listeContacts,
  listeEntreprises,
  listeOpportunites,
} from '../crm/fiches.js';
import { rechercher } from '../crm/recherche.js';
import { creerProfil, listeProfils, modifierProfil, regler } from '../crm/suivis.js';
import { detailRendezVous, listeRendezVous } from '../crm/rendezvous.js';
import { etapes } from '../db/schema.js';
import { identifiant } from './identifiant.js';
import type { ApiDeps } from './routes.js';

const recherche = z.object({ q: z.string().max(200).optional() });
const uuid = z.uuid();
const nomProfil = z.string().max(200);
const reglage = z.strictObject({
  etapeRadar: z.enum(['a_enrichir', 'pret', 'contacte', 'repondu']).nullable().optional(),
  priorite: z.enum(['haute', 'moyenne', 'basse']).nullable().optional(),
  apporteurId: uuid.nullable().optional(),
  gestionnaireId: uuid.nullable().optional(),
});
const adresse = z.object({ email: z.string().max(500) });
const saisie = z.strictObject({
  type: z.enum(['entreprise', 'contact', 'affaire']),
  nom: z.string().max(500).optional(),
  site: z.string().max(500).optional(),
  email: z.string().max(500).optional(),
});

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
  app.get('/api/crm/accueil', async (request) =>
    accueil(db, deps.now(), {
      profil: z.object({ profil: uuid.optional() }).parse(request.query).profil,
      objectif: deps.config.objectifVentes,
    }),
  );
  app.get('/api/contributions', async () => contributions(db));
  app.get('/api/recherche', async (request) =>
    rechercher(db, recherche.parse(request.query).q ?? ''),
  );
  app.get('/api/activites', async () => activites(db, deps.now()));
  app.get('/api/rendez-vous', async () => listeRendezVous(db, deps.now()));
  app.get('/api/rendez-vous/:id', async (request) => {
    const r = await detailRendezVous(db, identifiant(request.params), deps.now());
    if (!r) throw new ErreurDemande('Fiche inconnue.', 404);
    return r;
  });
  // A body rather than a query: typed names and addresses stay out of the request log.
  app.post('/api/doublons', async (request) => doublonsPossibles(db, saisie.parse(request.body)));
  app.get('/api/entreprise-pour-adresse', async (request) =>
    entreprisePourAdresse(db, adresse.parse(request.query).email),
  );
  app.get('/api/profils', async () => listeProfils(db));
  app.post('/api/profils', async (request) =>
    creerProfil(db, z.strictObject({ nom: nomProfil }).parse(request.body).nom),
  );
  app.patch('/api/profils/:id', async (request) =>
    modifierProfil(
      db,
      identifiant(request.params),
      z
        .strictObject({ nom: nomProfil.optional(), actif: z.boolean().optional() })
        .parse(request.body),
    ),
  );
  app.put('/api/suivis/:type/:id', async (request) => {
    const { type } = z
      .object({ type: z.enum(['entreprise', 'contact', 'affaire']) })
      .parse(request.params);
    const id = identifiant(request.params);
    await regler(db, type, id, reglage.parse(request.body));
    const lire = { entreprise: ficheEntreprise, contact: ficheContact, affaire: ficheOpportunite }[
      type
    ];
    return (await lire(db, id, deps.now()))!.suivi;
  });
  app.get('/api/etapes', async () => db.select().from(etapes).orderBy(asc(etapes.ordre)));
}
