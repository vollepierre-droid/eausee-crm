import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { fauxHubspot } from '../../../test/faux-hubspot.js';
import { createTestDb } from '../../../test/postgres.js';
import * as s from '../../db/schema.js';
import { listeOpportunites } from '../../crm/fiches.js';
import { listeOrganisations } from '../../crm/lectures.js';
import { createHubspotClient } from './client.js';
import { syncHubspot } from './sync.js';

const bases: { close(): Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(bases.splice(0).map((b) => b.close()));
});

const assoc = (type: string, ...ids: string[]) => ({
  [type]: { results: ids.map((id) => ({ id, type: 'x' })) },
});
const donnees = () => ({
  pipelines: [
    {
      id: 'default',
      stages: [
        { id: 'rdv', label: 'Rendez-vous', displayOrder: 0, metadata: { probability: '0.2' } },
      ],
    },
  ],
  proprietes: {
    companies: { eausee_domaine: { options: [{ value: 'Commercial' }, { value: 'R&D' }] } },
  },
  objets: {
    companies: [
      { id: '1', properties: { name: 'Cave Fictive', city: 'Ville-Démo' } },
      { id: '2', properties: { name: '', domain: '' } },
    ],
    contacts: [
      {
        id: '10',
        properties: { firstname: 'Lou', lastname: 'Maquette', email: 'lou@example.com' },
        associations: assoc('companies', '1', '1'),
      },
    ],
    deals: [
      {
        id: '20',
        properties: { dealname: 'Station', dealstage: 'rdv', pipeline: 'default' },
        associations: { ...assoc('companies', '1'), ...assoc('contacts', '10') },
      },
      { id: '21', properties: { dealname: 'Autre pipeline', dealstage: 'z', pipeline: 'autre' } },
    ],
    tasks: [
      {
        id: '30',
        properties: {
          hs_task_subject: 'Rappeler',
          hs_task_type: 'CALL',
          hs_timestamp: '2026-12-02T09:00:00Z',
        },
        associations: assoc('contacts', '10'),
      },
    ],
    notes: [
      {
        id: '40',
        properties: { hs_note_body: 'Visite', hs_timestamp: '2026-11-03T09:00:00Z' },
        associations: assoc('companies', '1'),
      },
    ],
  },
});

async function monter() {
  const base = await createTestDb();
  bases.push(base);
  const faux = fauxHubspot(donnees());
  const client = createHubspotClient('change-me', { fetch: faux.fetch, sleep: async () => {} });
  const passer = (now = new Date('2026-12-01T08:00:00Z')) =>
    syncHubspot(base.db, client, { pipelineId: 'default', now: () => now });
  const societe = async (id: string) =>
    (await base.db.select().from(s.entreprises).where(eq(s.entreprises.sourceId, id)))[0]!;
  const personne = async (id: string) =>
    (await base.db.select().from(s.contacts).where(eq(s.contacts.sourceId, id)))[0]!;
  const etat = async () => (await base.db.select().from(s.etatsSources))[0]!;
  return { base, db: base.db, faux, passer, societe, personne, etat };
}

const photo = async (db: Awaited<ReturnType<typeof monter>>['db']) =>
  JSON.stringify(
    await Promise.all(
      [
        s.entreprises,
        s.contacts,
        s.contactEmails,
        s.opportunites,
        s.taches,
        s.activites,
        s.affaireContacts,
        s.affaireEntreprises,
        s.contactEntreprises,
      ].map(async (t) =>
        (await db.select().from(t)).map((l) => `${l.id}:${l.updatedAt.toISOString()}`).sort(),
      ),
    ),
  );

describe('synchronisation HubSpot', () => {
  it('crée les fiches, les liaisons, les étapes et les domaines', async () => {
    const m = await monter();
    const r = await m.passer();
    expect(r.erreurs).toEqual([]);
    expect(r.crees).toBe(6);
    const cave = await m.societe('1');
    const lou = await m.personne('10');
    expect(lou.entrepriseId).toBe(cave.id);
    expect(await m.db.select().from(s.contactEntreprises)).toHaveLength(1);
    expect(await m.db.select().from(s.contactEmails)).toMatchObject([
      { email: 'lou@example.com', principal: true },
    ]);
    const affaires = await m.db.select().from(s.opportunites);
    expect(affaires).toMatchObject([
      { titre: 'Station', entrepriseId: cave.id, contactId: lou.id },
    ]);
    expect((await m.db.select().from(s.taches))[0]).toMatchObject({
      contactId: lou.id,
      canal: 'appel',
    });
    expect((await m.db.select().from(s.activites))[0]).toMatchObject({
      entrepriseId: cave.id,
      type: 'note',
    });
    expect(await m.db.select().from(s.etapes)).toMatchObject([{ id: 'rdv', probabilite: 20 }]);
    expect((await m.db.select().from(s.reglages))[0]).toEqual({
      cle: 'domaines',
      valeur: ['Commercial', 'R&D'],
    });
    expect((await m.etat()).dernierSucces).toEqual(new Date('2026-12-01T08:00:00Z'));
  });

  it('importe une société sans nom', async () => {
    const m = await monter();
    await m.passer();
    expect((await m.societe('2')).nom).toBe('Sans nom (2)');
  });

  it('ne change rien lors d’une seconde synchro identique', async () => {
    const m = await monter();
    await m.passer();
    const avant = await photo(m.db);
    const r = await m.passer();
    expect(r).toMatchObject({ crees: 0, maj: 0, erreurs: [] });
    expect(await photo(m.db)).toBe(avant);
  });

  it('vide un champ vidé, garde un champ absent, retire une liaison disparue', async () => {
    const m = await monter();
    await m.passer();
    const cave = m.faux.objets('companies')[0]!;
    cave.properties = { city: '' };
    m.faux.objets('contacts')[0]!.associations = undefined;
    const r = await m.passer();
    expect(r.maj).toBeGreaterThan(0);
    expect(await m.societe('1')).toMatchObject({ nom: 'Cave Fictive', ville: null });
    expect((await m.personne('10')).entrepriseId).toBeNull();
    expect(await m.db.select().from(s.contactEntreprises)).toHaveLength(0);
  });

  it('garde une fiche disparue de HubSpot, une fiche locale et une liaison locale', async () => {
    const m = await monter();
    await m.passer();
    const [locale] = await m.db.insert(s.entreprises).values({ nom: 'Fiche locale' }).returning();
    const lou = await m.personne('10');
    await m.db.insert(s.contactEntreprises).values({ contactId: lou.id, entrepriseId: locale!.id });
    m.faux.objets('companies').splice(1, 1);
    await m.passer();
    expect(await m.db.select().from(s.entreprises)).toHaveLength(3);
    expect(await m.db.select().from(s.contactEntreprises)).toHaveLength(2);
  });

  it.each([500, 429])('laisse les contacts intacts après un %i en page 2', async (statut) => {
    const m = await monter();
    await m.passer();
    m.faux.objets('contacts').push(
      ...Array.from({ length: 120 }, (_, i) => ({
        id: String(500 + i),
        properties: { firstname: 'N' },
      })),
    );
    m.faux.objets('contacts')[0]!.properties.firstname = 'Changé';
    m.faux.objets('companies')[0]!.properties.city = 'Nouvelle';
    m.faux.echouerQuand(
      (chemin) => chemin.startsWith('/crm/v3/objects/contacts') && chemin.includes('after=100'),
      statut,
    );
    const r = await m.passer(new Date('2026-12-02T08:00:00Z'));
    expect(r.erreurs.join(' ')).toContain(String(statut));
    expect(await m.db.select().from(s.contacts)).toHaveLength(1);
    expect((await m.personne('10')).nom).toBe('Lou Maquette');
    expect((await m.societe('1')).ville).toBe('Nouvelle');
    expect(await m.etat()).toMatchObject({
      dernierSucces: new Date('2026-12-01T08:00:00Z'),
      derniereTentative: new Date('2026-12-02T08:00:00Z'),
      erreur: expect.stringContaining(String(statut)),
    });
  });

  it('continue après un refus d’accès à un historique', async () => {
    const m = await monter();
    m.faux.echouer('/crm/v3/objects/calls', 403);
    const r = await m.passer();
    expect(r.erreurs.join(' ')).toContain('calls');
    expect(await m.db.select().from(s.activites)).toHaveLength(1);
    expect((await m.etat()).dernierSucces).not.toBeNull();
  });

  it('note une fiche illisible et importe les autres', async () => {
    const m = await monter();
    m.faux.objets('notes').push({ id: '41', properties: { hs_note_body: 'sans date' } });
    const r = await m.passer();
    expect(r.erreurs).toEqual([expect.stringContaining('notes 41')]);
    expect(await m.db.select().from(s.activites)).toHaveLength(1);
  });

  it('signale un pipeline inconnu', async () => {
    const m = await monter();
    const r = await syncHubspot(m.db, createHubspotClient('change-me', { fetch: m.faux.fetch }), {
      pipelineId: 'absent',
    });
    expect(r.erreurs.join(' ')).toContain('absent');
    expect(await m.db.select().from(s.entreprises)).toHaveLength(0);
  });

  it('prend la société principale, pas la première citée', async () => {
    const m = await monter();
    m.faux.objets('contacts')[0]!.associations = {
      companies: {
        results: [
          { id: '2', type: 'contact_to_company_unlabeled' },
          { id: '1', type: 'contact_to_company_unlabeled' },
          { id: '1', type: 'contact_to_company' },
        ],
      },
    };
    await m.passer();
    expect((await m.personne('10')).entrepriseId).toBe((await m.societe('1')).id);
    const liens = await m.db.select().from(s.contactEntreprises);
    expect(liens.find((l) => l.principal)!.entrepriseId).toBe((await m.societe('1')).id);
    expect(liens).toHaveLength(2);
  });

  it('compte un échange pour chaque société et contact associés', async () => {
    const m = await monter();
    m.faux.objets('contacts').push({
      id: '11',
      properties: { firstname: 'Noa' },
      associations: assoc('companies', '2'),
    });
    m.faux.objets('notes')[0]!.associations = assoc('contacts', '10', '11');
    await m.passer();
    const liste = await listeOrganisations(m.db, {}, new Date('2026-12-01T08:00:00Z'));
    expect(liste.map((o) => o.dernierEchange)).toEqual([
      '2026-11-03T09:00:00.000Z',
      '2026-11-03T09:00:00.000Z',
    ]);
    // A removed association stops counting.
    m.faux.objets('notes')[0]!.associations = assoc('contacts', '10');
    await m.passer();
    const apres = await listeOrganisations(m.db, {}, new Date('2026-12-01T08:00:00Z'));
    expect(apres.filter((o) => o.dernierEchange)).toHaveLength(1);
  });

  const dansLePipeline = async (m: Awaited<ReturnType<typeof monter>>) =>
    (await listeOpportunites(m.db, undefined, new Date())).filter((o) => !o.horsPipeline);

  it.each(['autre pipeline', 'archivée'])(
    'retire du pipeline une affaire %s, sans la supprimer, et la remet à son retour',
    async (cas) => {
      const m = await monter();
      await m.passer();
      const original = { ...m.faux.objets('deals')[0]! };
      if (cas === 'archivée') m.faux.objets('deals').splice(0, 1);
      else m.faux.objets('deals')[0]!.properties = { ...original.properties, pipeline: 'autre' };
      await m.passer();
      expect(await m.db.select().from(s.opportunites)).toMatchObject([{ horsPipeline: true }]);
      expect((await dansLePipeline(m)).map((o) => o.titre)).toEqual([]);
      if (cas === 'archivée') m.faux.objets('deals').unshift(original);
      else m.faux.objets('deals')[0]!.properties = original.properties;
      await m.passer();
      expect(await dansLePipeline(m)).toHaveLength(1);
    },
  );

  it('n’annule pas une écriture faite pendant la lecture', async () => {
    const m = await monter();
    await m.passer();
    const pendant: typeof fetch = async (u, init) => {
      const r = await m.faux.fetch(u, init);
      if (String(u).includes('/objects/tasks?')) {
        await m.db.update(s.taches).set({ faitAt: new Date('2026-12-01T10:00:00Z') });
      }
      return r;
    };
    await syncHubspot(m.db, createHubspotClient('change-me', { fetch: pendant }), {
      pipelineId: 'default',
    });
    // HubSpot still answered with the task open, read before the write.
    expect((await m.db.select().from(s.taches))[0]!.titre).toBe('Rappeler');
    m.faux.objets('tasks')[0]!.properties.hs_task_status = 'NOT_STARTED';
    // Open again locally, so that the write during the read really changes the record.
    await m.db.update(s.taches).set({ faitAt: null });
    await syncHubspot(m.db, createHubspotClient('change-me', { fetch: pendant }), {
      pipelineId: 'default',
    });
    expect((await m.db.select().from(s.taches))[0]!.faitAt).not.toBeNull();
  });
});
