import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z, ZodError } from 'zod';
import type { Config } from '../config.js';
import { GoogleError, type GoogleClient } from '../connecteurs/google/client.js';
import { aUnJeton } from '../connecteurs/google/jetons.js';
import { HubspotError, type HubspotClient } from '../connecteurs/hubspot/client.js';
import type { Planificateur } from '../connecteurs/hubspot/planificateur.js';
import { ErreurDemande, executer, type Operation } from '../connecteurs/hubspot/write.js';
import {
  domainesConnus,
  ficheOrganisation,
  listeOrganisations,
  pipeline,
} from '../crm/lectures.js';
import { semaine } from '../crm/agenda.js';
import { journee } from '../crm/journee.js';
import { ERREUR_BLOCS } from '../crm/publication.js';
import { jourParis } from '../crm/regles.js';
import { ecrituresReelles, reglerEcritures } from '../crm/verrou.js';
import { dateReport } from '../planification/mode.js';
import type { ReglageRelances } from '../relances/reglage.js';
import { registerRelances } from './relances.js';
import { registerCrm } from './crm.js';
import { registerCaptures } from './captures.js';
import { registerExecutant } from './executant.js';
import { identifiant } from './identifiant.js';
import type { Reglage } from '../planification/reglage.js';
import type { Db } from '../db/index.js';
import { etatsSources, reglages } from '../db/schema.js';

export type ApiDeps = {
  config: Config;
  db: Db;
  hubspot: HubspotClient | null;
  synchro: Planificateur | null;
  now: () => Date;
  agenda?: Planificateur | null;
  reglage: Reglage;
  relances: ReglageRelances;
  google: GoogleClient | null;
};
export type EtatSource = {
  source: 'hubspot' | 'google';
  connecte: boolean;
  etat: 'a_jour' | 'erreur' | 'jamais';
  dernierSucces: string | null;
  message: string | null;
};

const uuid = z.uuid();
const texte = z.string().max(2000).nullable().optional();
const fiche = {
  domaineRelation: texte,
  rythmeContactJours: z.number().int().positive().nullable().optional(),
  prochaineAction: texte,
};
const champsFiche = z.strictObject(fiche);
const champsContact = z.strictObject({ ...fiche, fonction: texte, email: texte, telephone: texte });
const nouveau = z.strictObject({
  entrepriseId: uuid,
  prenom: z.string().max(200),
  nom: z.string().max(200),
  champs: champsContact.default({}),
});
const note = z.strictObject({
  cible: z.strictObject({ type: z.enum(['entreprise', 'contact', 'affaire']), id: uuid }),
  texte: z.string().max(60_000),
});
const echeance = z.iso.datetime({ offset: true });
const nouvelleTache = z.strictObject({
  titre: z.string().max(500),
  type: z.enum(['appel', 'email', 'tache']),
  echeance,
  entrepriseId: uuid.optional(),
  contactId: uuid.optional(),
  opportuniteId: uuid.optional(),
});
const nouvelleEntreprise = z.strictObject({
  nom: z.string().max(500),
  site: z.string().max(500).optional(),
});
const nouvelleAffaire = z.strictObject({
  titre: z.string().max(500),
  entrepriseId: uuid,
  contactId: uuid.optional(),
  etape: z.string().max(200),
  montant: z.number().int().min(0).max(2_000_000_000).optional(),
  echeance: z.iso.date().optional(),
});
const periode = z.object({ du: z.iso.date(), au: z.iso.date() });
const filtres = z.object({
  domaine: z.string().optional(),
  refroidit: z.literal('1').optional(),
  client: z.literal('1').optional(),
  q: z.string().optional(),
});

const NOMS = { hubspot: 'HubSpot', google: 'Google Agenda' } as const;

async function etatSource(
  db: Db,
  source: EtatSource['source'],
  connecte: boolean,
): Promise<EtatSource> {
  const [l] = await db.select().from(etatsSources).where(eq(etatsSources.source, source));
  const base = { source, connecte, dernierSucces: l?.dernierSucces?.toISOString() ?? null };
  if (!connecte) {
    return { ...base, etat: 'jamais', message: `${NOMS[source]} n’est pas connecté.` };
  }
  if (!l?.derniereTentative) return { ...base, etat: 'jamais', message: null };
  const aJour = l.dernierSucces?.getTime() === l.derniereTentative.getTime();
  return { ...base, etat: aJour ? 'a_jour' : 'erreur', message: l.erreur };
}

export function registerApi(app: FastifyInstance, deps: ApiDeps): void {
  const { db, config } = deps;
  const sourceGoogle = async () => {
    const source = await etatSource(db, 'google', await aUnJeton(db));
    const [echec] = await db.select().from(reglages).where(eq(reglages.cle, ERREUR_BLOCS));
    if (!source.connecte || typeof echec?.valeur !== 'string') return source;
    return { ...source, etat: 'erreur' as const, message: `Blocs non écrits : ${echec.valeur}` };
  };
  const etat = async () => ({
    sources: [await etatSource(db, 'hubspot', deps.hubspot !== null), await sourceGoogle()],
    ecritures: await ecrituresReelles(db, config),
    domaines: await domainesConnus(db, config.domaines),
  });
  const contexte = async () => {
    if (!deps.hubspot)
      throw Object.assign(new Error('HubSpot n’est pas connecté.'), { statusCode: 503 });
    const { reelles } = await ecrituresReelles(db, config);
    return {
      db,
      client: deps.hubspot,
      reel: reelles,
      baseLegale: config.hubspot.baseLegale,
      proprietaire: config.hubspot.proprietaire,
      pipelineId: config.hubspot.pipelineId,
    };
  };
  const ecrire = async (operation: Operation) => executer(await contexte(), operation);

  app.setErrorHandler((error: Error & { statusCode?: number }, _request, reply) => {
    const envoyer = (statut: number, message: string) =>
      reply.code(statut).send({ error: message });
    if (error instanceof ErreurDemande) return envoyer(error.status, error.message);
    if (error instanceof ZodError) return envoyer(400, 'Demande invalide.');
    if (error instanceof GoogleError) return envoyer(502, error.message);
    if (error instanceof HubspotError || error.cause instanceof HubspotError) {
      return envoyer(502, error.message);
    }
    if (error.statusCode && (error.statusCode < 500 || error.statusCode === 503)) {
      return envoyer(error.statusCode, error.message);
    }
    // A query error quotes its parameters, hence typed texts: only its kind is logged.
    const code = (error.cause as { code?: unknown } | undefined)?.code;
    console.error('Erreur interne :', error.name, typeof code === 'string' ? code : '');
    return envoyer(500, 'Erreur interne.');
  });

  registerRelances(app, deps, contexte);
  registerCaptures(app, deps, contexte);
  registerExecutant(app, deps);
  registerCrm(app, deps);

  app.get('/api/organisations', async (request) => {
    const f = filtres.parse(request.query);
    return listeOrganisations(
      db,
      { domaine: f.domaine, q: f.q, refroidit: f.refroidit === '1', client: f.client === '1' },
      deps.now(),
    );
  });
  app.get('/api/organisations/:id', async (request) => {
    const r = await ficheOrganisation(db, identifiant(request.params), deps.now());
    if (!r) throw new ErreurDemande('Fiche inconnue.', 404);
    return r;
  });
  app.get('/api/pipeline', async () => pipeline(db, deps.now()));
  app.get('/api/etat', etat);
  app.get('/api/journee', async () =>
    journee(db, { maintenant: deps.now(), reglage: deps.reglage }),
  );
  app.get('/api/agenda', async (request) => {
    const { du, au } = periode.parse(request.query);
    const jours = (Date.parse(au) - Date.parse(du)) / 86_400_000;
    if (jours < 0 || jours > 62) throw new ErreurDemande('Période invalide.');
    return semaine(db, { du, au, maintenant: deps.now() });
  });

  app.patch('/api/organisations/:id', async (request) =>
    ecrire({
      op: 'entreprise.modifier',
      id: identifiant(request.params),
      champs: champsFiche.parse(request.body),
    }),
  );
  app.post('/api/entreprises', async (request) =>
    ecrire({ op: 'entreprise.creer', ...nouvelleEntreprise.parse(request.body) }),
  );
  app.post('/api/opportunites', async (request) =>
    ecrire({ op: 'affaire.creer', ...nouvelleAffaire.parse(request.body) }),
  );
  app.post('/api/contacts', async (request) =>
    ecrire({ op: 'contact.creer', ...nouveau.parse(request.body) }),
  );
  app.patch('/api/contacts/:id', async (request) =>
    ecrire({
      op: 'contact.modifier',
      id: identifiant(request.params),
      champs: champsContact.parse(request.body),
    }),
  );
  app.post('/api/affaires/:id/etape', async (request) => {
    const { etape } = z.strictObject({ etape: z.string() }).parse(request.body);
    return ecrire({ op: 'affaire.etape', id: identifiant(request.params), etape });
  });
  app.post('/api/notes', async (request) =>
    ecrire({ op: 'note.creer', ...note.parse(request.body) }),
  );

  app.post('/api/taches', async (request) =>
    ecrire({ op: 'tache.creer', ...nouvelleTache.parse(request.body) }),
  );
  app.post('/api/taches/:id/fait', async (request) =>
    ecrire({ op: 'tache.terminer', id: identifiant(request.params) }),
  );
  app.post('/api/taches/:id/reporter', async (request) => {
    const corps = z.strictObject({ echeance: echeance.optional() }).parse(request.body ?? {});
    return ecrire({
      op: 'tache.planifier',
      id: identifiant(request.params),
      echeance: corps.echeance ?? dateReport(jourParis(deps.now()), deps.reglage).toISOString(),
    });
  });

  app.put('/api/reglages/ecritures', async (request) => {
    const { actif } = z.strictObject({ actif: z.boolean() }).parse(request.body);
    await reglerEcritures(db, actif);
    return ecrituresReelles(db, config);
  });
  app.post('/api/synchro', async () => {
    if (!deps.synchro)
      throw Object.assign(new Error('HubSpot n’est pas connecté.'), { statusCode: 503 });
    await deps.synchro.maintenant();
    return etat();
  });
}
