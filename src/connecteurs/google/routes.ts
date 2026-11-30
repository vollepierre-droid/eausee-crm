import type { FastifyInstance } from 'fastify';
import type { Config } from '../../config.js';
import type { Db } from '../../db/index.js';
import { ErreurDemande } from '../hubspot/write.js';
import { ecrireJeton } from './jetons.js';
import { adresseAutorisation, alea, defiDe, echangerCode } from './oauth.js';

const DUREE_ETAT = 10 * 60_000;

export function registerGoogle(
  app: FastifyInstance,
  deps: { config: Config; db: Db; now: () => Date; fetch?: typeof fetch; apres?: () => void },
): void {
  // Single user, single process: pending authorisations live in memory.
  const attentes = new Map<string, { verificateur: string; expire: number }>();
  const retour = `http://localhost:${deps.config.port}/api/google/retour`;
  const reglages = () => {
    const { clientId, clientSecret } = deps.config.google;
    const cle = deps.config.cleChiffrement;
    if (!clientId || !clientSecret || !cle) {
      throw Object.assign(
        new Error('Renseignez GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET et CLE_CHIFFREMENT.'),
        { statusCode: 503 },
      );
    }
    return { clientId, clientSecret, cle };
  };

  app.get('/api/google/connexion', async (_request, reply) => {
    const { clientId } = reglages();
    const etat = alea();
    const verificateur = alea();
    attentes.set(etat, { verificateur, expire: deps.now().getTime() + DUREE_ETAT });
    return reply.redirect(
      adresseAutorisation({ clientId, retour, etat, defi: defiDe(verificateur) }),
    );
  });

  app.get('/api/google/retour', async (request, reply) => {
    const { clientId, clientSecret, cle } = reglages();
    const q = request.query as { code?: string; state?: string; error?: string };
    const attente = q.state ? attentes.get(q.state) : undefined;
    if (q.state) attentes.delete(q.state);
    if (!attente || attente.expire < deps.now().getTime()) {
      throw new ErreurDemande('Demande de connexion inconnue ou expirée : recommencez.');
    }
    if (q.error || !q.code) throw new ErreurDemande('Connexion à Google refusée.');
    const jeton = await echangerCode({
      clientId,
      clientSecret,
      code: q.code,
      retour,
      verificateur: attente.verificateur,
      ...(deps.fetch ? { fetch: deps.fetch } : {}),
    });
    await ecrireJeton(deps.db, cle, jeton);
    deps.apres?.();
    return reply.redirect('/#/secretaire');
  });
}
