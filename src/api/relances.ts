import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { creerBrouillon } from '../connecteurs/google/gmail.js';
import { ErreurDemande, type Contexte } from '../connecteurs/hubspot/write.js';
import { conclure, ecarter, reporter } from '../crm/conclure.js';
import { contexteAction } from '../crm/contexte.js';
import { file, relances } from '../crm/relances.js';
import { ecrituresReelles } from '../crm/verrou.js';
import { annulerVentilation, ventilerFile } from '../crm/ventiler.js';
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

const ventilation = z.strictObject({
  cles: z.array(cle).min(1).max(2000),
  apercu: z.boolean(),
  taches: z.array(z.uuid()).max(10_000).optional(),
  repartition: z
    .array(z.strictObject({ jour: z.iso.date(), cles: z.array(cle).max(2000) }))
    .max(100)
    .optional(),
});
const annulation = z.strictObject({ lot: z.uuid() });

const brouillon = z.strictObject({
  cle,
  // The address on screen, only compared: the recipient comes from the record.
  adresse: z.string().max(320),
  objet: z.string().max(500),
  corps: z.string().trim().min(1).max(60_000),
});
const demandeContexte = z.object({ cle });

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
  app.post('/api/relances/ventiler', async (request) => {
    const corps = ventilation.parse(request.body);
    return ventilerFile(await contexte(), environnement(), corps);
  });
  app.post('/api/relances/ventiler/annuler', async (request) => {
    const { lot } = annulation.parse(request.body);
    return annulerVentilation(await contexte(), lot);
  });
  app.get('/api/relances/contexte', async (request) =>
    contexteAction(db, deps.google, options(), demandeContexte.parse(request.query).cle),
  );
  app.post('/api/relances/brouillon', async (request) => {
    const corps = brouillon.parse(request.body);
    if (!deps.google) {
      throw Object.assign(new Error('Google n’est pas connecté.'), { statusCode: 503 });
    }
    const action = (await file(db, options())).actions.find((a) => a.cle === corps.cle);
    if (!action) throw new ErreurDemande('Cette action a changé : rechargez la file.', 409);
    // The recipient comes from the record, never from the browser.
    const a = action.contact?.email;
    if (!a) throw new ErreurDemande('Ce contact n’a pas d’adresse.');
    if (a !== corps.adresse) {
      throw new ErreurDemande('L’adresse du contact a changé : rechargez la file.', 409);
    }
    if (!(await ecrituresReelles(db, config)).reelles) return { simulation: true };
    await creerBrouillon(deps.google, { a, objet: corps.objet, corps: corps.corps });
    return { simulation: false };
  });
  app.post('/api/relances/ecarter', async (request) =>
    ecarter(db, options(), ecart.parse(request.body)),
  );
}
