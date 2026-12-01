import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { fauxHubspot } from '../../../test/faux-hubspot.js';
import { createTestDb } from '../../../test/postgres.js';
import { loadConfig } from '../../config.js';
import { ecrituresReelles, reglerEcritures } from '../../crm/verrou.js';
import * as s from '../../db/schema.js';
import { createHubspotClient } from './client.js';
import { executer, type Operation } from './write.js';

const bases: { close(): Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(bases.splice(0).map((b) => b.close()));
});

async function monter() {
  const base = await createTestDb();
  bases.push(base);
  const { db } = base;
  const faux = fauxHubspot({
    objets: {
      companies: [{ id: '1', properties: { name: 'Cave Fictive' } }],
      contacts: [{ id: '10', properties: { firstname: 'Lou' } }],
      deals: [{ id: '20', properties: { dealname: 'Station', dealstage: 'rdv' } }],
    },
  });
  const client = createHubspotClient('change-me', { fetch: faux.fetch, sleep: async () => {} });
  const hs = { source: 'hubspot' };
  const [e] = await db
    .insert(s.entreprises)
    .values({ ...hs, sourceId: '1', nom: 'Cave Fictive' })
    .returning();
  const [c] = await db
    .insert(s.contacts)
    .values({ ...hs, sourceId: '10', nom: 'Lou' })
    .returning();
  const [a] = await db
    .insert(s.opportunites)
    .values({ ...hs, sourceId: '20', titre: 'Station', etape: 'rdv' })
    .returning();
  await db.insert(s.etapes).values([
    { id: 'rdv', label: 'Rendez-vous', ordre: 0 },
    { id: 'gagnee', label: 'Gagnée', ordre: 1, clos: true, gagne: true },
  ]);
  const faire = (
    op: Operation,
    reel = true,
    baseLegale: string | null = 'Base de test',
    proprietaire: string | null = null,
  ) => executer({ db, client, reel, baseLegale, proprietaire, pipelineId: 'ventes' }, op);
  faux
    .objets('tasks')
    .push({ id: '30', properties: { hs_task_subject: 'Rappeler', hs_task_status: 'NOT_STARTED' } });
  const [t] = await db
    .insert(s.taches)
    .values({
      ...hs,
      sourceId: '30',
      titre: 'Rappeler',
      echeance: new Date('2026-12-01T09:00:00Z'),
    })
    .returning();
  return { db, faux, faire, entreprise: e!.id, contact: c!.id, affaire: a!.id, tache: t!.id };
}
type M = Awaited<ReturnType<typeof monter>>;
const societe = async (m: M) =>
  (await m.db.select().from(s.entreprises).where(eq(s.entreprises.id, m.entreprise)))[0]!;
const modifier = (m: M): Operation => ({
  op: 'entreprise.modifier',
  id: m.entreprise,
  champs: { domaineRelation: 'R&D', rythmeContactJours: 45, prochaineAction: 'Rappeler' },
});

describe('double verrou', () => {
  it.each([
    [false, false, false],
    [false, true, false],
    [true, false, false],
    [true, true, true],
  ])('serveur %s, réglage %s → réelles %s', async (serveur, reglage, reelles) => {
    const m = await monter();
    await reglerEcritures(m.db, reglage);
    const config = loadConfig({ DATABASE_URL: 'x', REAL_WRITES: serveur ? 'on' : 'off' });
    expect(await ecrituresReelles(m.db, config)).toEqual({ serveur, reglage, reelles });
  });

  it('fermé : aucun appel, base inchangée, simulation', async () => {
    const m = await monter();
    const avant = await societe(m);
    for (const op of [
      modifier(m),
      {
        op: 'contact.creer',
        entrepriseId: m.entreprise,
        prenom: 'Noa',
        nom: 'Prototype',
        champs: {},
      },
      { op: 'affaire.etape', id: m.affaire, etape: 'gagnee' },
      { op: 'note.creer', cible: { type: 'entreprise', id: m.entreprise }, texte: 'Note' },
    ] satisfies Operation[]) {
      expect(await m.faire(op, false)).toEqual({ simulation: true });
    }
    expect(m.faux.appels).toHaveLength(0);
    expect(await societe(m)).toEqual(avant);
    expect(await m.db.select().from(s.contacts)).toHaveLength(1);
  });
});

describe('écritures ouvertes', () => {
  it('envoie les propriétés eausee_ et met la copie à jour', async () => {
    const m = await monter();
    expect(await m.faire(modifier(m))).toEqual({ simulation: false, id: m.entreprise });
    expect(m.faux.appels[0]).toMatchObject({
      method: 'PATCH',
      path: '/crm/v3/objects/companies/1',
      body: {
        properties: {
          eausee_domaine: 'R&D',
          eausee_rythme_contact: '45',
          eausee_prochaine_action: 'Rappeler',
        },
      },
    });
    expect(await societe(m)).toMatchObject({
      domaineRelation: 'R&D',
      rythmeContactJours: 45,
      nom: 'Cave Fictive',
    });
  });

  it('envoie une valeur nulle comme vide', async () => {
    const m = await monter();
    await m.faire({ op: 'contact.modifier', id: m.contact, champs: { telephone: null } });
    expect(m.faux.appels[0]!.body).toEqual({ properties: { phone: '' } });
  });

  it('laisse la base inchangée quand HubSpot refuse', async () => {
    const m = await monter();
    const avant = await societe(m);
    m.faux.echouer('/crm', 400);
    await expect(m.faire(modifier(m))).rejects.toMatchObject({ status: 400 });
    expect(await societe(m)).toEqual(avant);
  });

  it('crée un contact avec sa base légale et le rattache', async () => {
    const m = await monter();
    const r = await m.faire({
      op: 'contact.creer',
      entrepriseId: m.entreprise,
      prenom: 'Noa',
      nom: 'Prototype',
      champs: { email: 'noa@example.com' },
    });
    expect(m.faux.appels[0]!.body).toEqual({
      properties: {
        firstname: 'Noa',
        lastname: 'Prototype',
        email: 'noa@example.com',
        hs_legal_basis: 'Base de test',
      },
    });
    expect(m.faux.appels[1]).toMatchObject({
      method: 'PUT',
      path: '/crm/v4/objects/contacts/1001/associations/default/companies/1',
    });
    const cree = (await m.db.select().from(s.contacts)).find((c) => c.sourceId === '1001')!;
    expect(cree).toMatchObject({ nom: 'Noa Prototype', entrepriseId: m.entreprise });
    expect(r).toEqual({ simulation: false, id: cree.id });
    expect(await m.db.select().from(s.contactEntreprises)).toHaveLength(1);
  });

  it('dit qu’un contact est créé mais non rattaché', async () => {
    const m = await monter();
    m.faux.echouer('/crm/v4', 400);
    await expect(
      m.faire({
        op: 'contact.creer',
        entrepriseId: m.entreprise,
        prenom: 'Noa',
        nom: '',
        champs: {},
      }),
    ).rejects.toThrow('créé mais non rattaché');
    expect(await m.db.select().from(s.contacts)).toHaveLength(2);
  });

  it('change l’étape et la clôture', async () => {
    const m = await monter();
    await m.faire({ op: 'affaire.etape', id: m.affaire, etape: 'gagnee' });
    expect((await m.db.select().from(s.opportunites))[0]).toMatchObject({
      etape: 'gagnee',
      clos: 'gagne',
    });
  });

  it('crée une note, l’associe et l’ajoute à l’historique', async () => {
    const m = await monter();
    await m.faire({
      op: 'note.creer',
      cible: { type: 'contact', id: m.contact },
      texte: 'Prix <à revoir> & suite\nLigne 2',
    });
    expect(m.faux.appels[0]!.body).toMatchObject({
      properties: { hs_note_body: 'Prix &lt;à revoir&gt; &amp; suite<br>Ligne 2' },
    });
    expect(m.faux.appels[1]!.path).toBe(
      '/crm/v4/objects/notes/1001/associations/default/contacts/10',
    );
    expect(await m.db.select().from(s.activites)).toMatchObject([
      { sourceId: 'notes:1001', contactId: m.contact, resume: 'Prix <à revoir> & suite\nLigne 2' },
    ]);
  });
});

describe('refus avant tout appel', () => {
  const inconnu = '00000000-0000-0000-0000-000000000000';
  it('affaire sortie du pipeline', async () => {
    const m = await monter();
    await m.db.update(s.opportunites).set({ horsPipeline: true });
    await expect(m.faire({ op: 'affaire.etape', id: m.affaire, etape: 'gagnee' })).rejects.toThrow(
      'plus dans le pipeline',
    );
    expect(m.faux.appels).toHaveLength(0);
  });

  it.each<[string, (m: M) => Operation, string | null]>([
    ['étape inconnue', (m) => ({ op: 'affaire.etape', id: m.affaire, etape: 'zzz' }), 'x'],
    [
      'fiche inconnue',
      () => ({ op: 'entreprise.modifier', id: inconnu, champs: { prochaineAction: 'x' } }),
      'x',
    ],
    [
      'rythme négatif',
      (m) => ({ op: 'entreprise.modifier', id: m.entreprise, champs: { rythmeContactJours: -1 } }),
      'x',
    ],
    ['aucun champ', (m) => ({ op: 'entreprise.modifier', id: m.entreprise, champs: {} }), 'x'],
    [
      'note vide',
      (m) => ({ op: 'note.creer', cible: { type: 'entreprise', id: m.entreprise }, texte: '  ' }),
      'x',
    ],
    [
      'contact sans nom',
      (m) => ({
        op: 'contact.creer',
        entrepriseId: m.entreprise,
        prenom: ' ',
        nom: '',
        champs: {},
      }),
      'x',
    ],
    [
      'sans base légale',
      (m) => ({
        op: 'contact.creer',
        entrepriseId: m.entreprise,
        prenom: 'A',
        nom: 'B',
        champs: {},
      }),
      null,
    ],
  ])('%s', async (_cas, op, baseLegale) => {
    const m = await monter();
    await expect(m.faire(op(m), true, baseLegale)).rejects.toThrow();
    expect(m.faux.appels).toHaveLength(0);
  });
});

describe('tâches', () => {
  const lire = async (m: M) =>
    (await m.db.select().from(s.taches).where(eq(s.taches.id, m.tache)))[0]!;

  it('termine une tâche', async () => {
    const m = await monter();
    await m.faire({ op: 'tache.terminer', id: m.tache });
    expect(m.faux.appels[0]).toMatchObject({
      method: 'PATCH',
      path: '/crm/v3/objects/tasks/30',
      body: { properties: { hs_task_status: 'COMPLETED' } },
    });
    expect((await lire(m)).faitAt).toBeInstanceOf(Date);
    expect((await lire(m)).faitAt!.getFullYear()).toBeGreaterThan(2000);
  });

  it('change l’échéance', async () => {
    const m = await monter();
    await m.faire({ op: 'tache.planifier', id: m.tache, echeance: '2026-12-02T08:30:00.000Z' });
    expect(m.faux.appels[0]!.body).toEqual({
      properties: { hs_timestamp: '2026-12-02T08:30:00.000Z' },
    });
    expect((await lire(m)).echeance).toEqual(new Date('2026-12-02T08:30:00Z'));
  });

  it('attribue la tâche créée au propriétaire réglé', async () => {
    const m = await monter();
    const op: Operation = {
      op: 'tache.creer',
      titre: 'Préparer',
      type: 'tache',
      echeance: '2026-12-03T09:00:00.000Z',
    };
    await m.faire(op, true, null, '4242');
    expect(m.faux.appels[0]!.body).toMatchObject({ properties: { hubspot_owner_id: '4242' } });
    await m.faire(op);
    expect(JSON.stringify(m.faux.appels[1]!.body)).not.toContain('hubspot_owner_id');
  });

  it('crée une tâche associée', async () => {
    const m = await monter();
    await m.faire({
      op: 'tache.creer',
      titre: ' Préparer ',
      type: 'appel',
      echeance: '2026-12-03T09:00:00.000Z',
      entrepriseId: m.entreprise,
      contactId: m.contact,
    });
    expect(m.faux.appels[0]!.body).toMatchObject({
      properties: {
        hs_task_subject: 'Préparer',
        hs_task_type: 'CALL',
        hs_task_status: 'NOT_STARTED',
      },
    });
    expect(m.faux.appels.slice(1).map((a) => a.path)).toEqual([
      '/crm/v4/objects/tasks/1001/associations/default/companies/1',
      '/crm/v4/objects/tasks/1001/associations/default/contacts/10',
    ]);
    const cree = (await m.db.select().from(s.taches)).find((t) => t.sourceId === '1001');
    expect(cree).toMatchObject({
      titre: 'Préparer',
      canal: 'appel',
      entrepriseId: m.entreprise,
      contactId: m.contact,
    });
  });

  it('fermé : aucun appel', async () => {
    const m = await monter();
    expect(await m.faire({ op: 'tache.terminer', id: m.tache }, false)).toEqual({
      simulation: true,
    });
    expect(m.faux.appels).toHaveLength(0);
    expect((await lire(m)).faitAt).toBeNull();
  });

  it('laisse la tâche ouverte si HubSpot échoue', async () => {
    const m = await monter();
    m.faux.echouer('/crm', 500);
    await expect(m.faire({ op: 'tache.terminer', id: m.tache })).rejects.toThrow();
    expect((await lire(m)).faitAt).toBeNull();
  });

  it.each([
    [{ op: 'tache.creer', titre: ' ', type: 'tache', echeance: '2026-12-03T09:00:00Z' }],
    [{ op: 'tache.creer', titre: 'x', type: 'tache', echeance: 'demain' }],
    [
      {
        op: 'tache.planifier',
        id: '00000000-0000-0000-0000-000000000000',
        echeance: '2026-12-03T09:00:00Z',
      },
    ],
  ] as [Operation][])('refuse %j avant tout appel', async (op) => {
    const m = await monter();
    await expect(m.faire(op)).rejects.toThrow();
    expect(m.faux.appels).toHaveLength(0);
  });
});

describe('tâche d’une affaire', () => {
  it('rattache la tâche créée à l’affaire', async () => {
    const m = await monter();
    await m.faire({
      op: 'tache.creer',
      titre: 'Suivre',
      type: 'appel',
      echeance: '2026-12-02T09:00:00Z',
      opportuniteId: m.affaire,
    });
    const [creee] = await m.db.select().from(s.taches).where(eq(s.taches.titre, 'Suivre'));
    expect(creee!.opportuniteId).toBe(m.affaire);
    expect(m.faux.appels.some((a) => a.method === 'PUT' && a.path.includes('/deals/20'))).toBe(
      true,
    );
  });
});

describe('créer une entreprise', () => {
  const creer: Operation = {
    op: 'entreprise.creer',
    nom: '  Atelier Démo ',
    site: 'https://www.example.org/accueil',
  };

  it('verrou fermé : ni appel ni ligne', async () => {
    const m = await monter();
    expect(await m.faire(creer, false)).toEqual({ simulation: true });
    expect(m.faux.appels).toHaveLength(0);
    expect(await m.db.select().from(s.entreprises)).toHaveLength(1);
  });

  it('envoie le nom et le domaine, puis garde la fiche', async () => {
    const m = await monter();
    const r = await m.faire(creer);
    expect(m.faux.appels).toMatchObject([
      {
        method: 'POST',
        path: '/crm/v3/objects/companies',
        body: { properties: { name: 'Atelier Démo', domain: 'example.org' } },
      },
    ]);
    const [cree] = await m.db
      .select()
      .from(s.entreprises)
      .where(eq(s.entreprises.id, (r as { id: string }).id));
    expect(cree).toMatchObject({ nom: 'Atelier Démo', domaine: 'example.org', source: 'hubspot' });
  });

  it('omet un site sans domaine propre', async () => {
    const m = await monter();
    await m.faire({ op: 'entreprise.creer', nom: 'Sans site', site: '' });
    expect(m.faux.appels[0]!.body).toEqual({ properties: { name: 'Sans site' } });
  });

  it('refuse un nom vide, et ne garde rien si HubSpot refuse', async () => {
    const m = await monter();
    await expect(m.faire({ op: 'entreprise.creer', nom: '  ' })).rejects.toThrow('nom');
    m.faux.echouer('/crm/v3/objects/companies', 400);
    await expect(m.faire(creer)).rejects.toThrow();
    expect(await m.db.select().from(s.entreprises)).toHaveLength(1);
  });
});

describe('créer une opportunité', () => {
  const creer = (m: M, e: Partial<Extract<Operation, { op: 'affaire.creer' }>> = {}) =>
    ({
      op: 'affaire.creer',
      titre: 'Bassin',
      entrepriseId: m.entreprise,
      contactId: m.contact,
      etape: 'rdv',
      montant: 1200,
      echeance: '2026-12-31',
      ...e,
    }) satisfies Operation;

  it('verrou fermé : ni appel ni ligne', async () => {
    const m = await monter();
    expect(await m.faire(creer(m), false)).toEqual({ simulation: true });
    expect(m.faux.appels).toHaveLength(0);
    expect(await m.db.select().from(s.opportunites)).toHaveLength(1);
  });

  it('envoie les propriétés, associe et relie en local', async () => {
    const m = await monter();
    const r = (await m.faire(creer(m), true, null, '77')) as { id: string };
    expect(m.faux.appels[0]).toMatchObject({
      method: 'POST',
      path: '/crm/v3/objects/deals',
    });
    expect(m.faux.appels[0]!.body).toEqual({
      properties: {
        dealname: 'Bassin',
        dealstage: 'rdv',
        pipeline: 'ventes',
        amount: '1200',
        closedate: '2026-12-31',
        hubspot_owner_id: '77',
      },
    });
    const chemins = m.faux.appels.slice(1).map((a) => `${a.method} ${a.path}`);
    expect(chemins).toEqual([
      expect.stringMatching(
        /^PUT \/crm\/v4\/objects\/deals\/\d+\/associations\/default\/companies\/1$/,
      ),
      expect.stringMatching(
        /^PUT \/crm\/v4\/objects\/deals\/\d+\/associations\/default\/contacts\/10$/,
      ),
    ]);
    const [cree] = await m.db.select().from(s.opportunites).where(eq(s.opportunites.id, r.id));
    expect(cree).toMatchObject({
      titre: 'Bassin',
      etape: 'rdv',
      montant: 1200,
      echeance: '2026-12-31',
      clos: null,
      entrepriseId: m.entreprise,
      contactId: m.contact,
    });
    expect(await m.db.select().from(s.affaireEntreprises)).toMatchObject([
      { opportuniteId: r.id, entrepriseId: m.entreprise, principal: true },
    ]);
    expect(await m.db.select().from(s.affaireContacts)).toMatchObject([
      { opportuniteId: r.id, contactId: m.contact, principal: true },
    ]);
  });

  it('omet ce qui n’est pas saisi', async () => {
    const m = await monter();
    await m.faire(creer(m, { contactId: undefined, montant: undefined, echeance: undefined }));
    expect(m.faux.appels[0]!.body).toEqual({
      properties: { dealname: 'Bassin', dealstage: 'rdv', pipeline: 'ventes' },
    });
    expect(await m.db.select().from(s.affaireContacts)).toHaveLength(0);
  });

  it.each([
    [{ titre: ' ' }, 'titre'],
    [{ etape: 'absente' }, 'Étape inconnue.'],
    [{ etape: 'gagnee' }, 'Étape inconnue.'],
    [{ montant: -1 }, 'montant'],
    [{ entrepriseId: '00000000-0000-0000-0000-000000000000' }, 'Fiche inconnue.'],
  ])('refuse %o sans rien appeler', async (e, message) => {
    const m = await monter();
    await expect(m.faire(creer(m, e))).rejects.toThrow(message);
    expect(m.faux.appels).toHaveLength(0);
  });

  it('garde l’opportunité quand un rattachement est refusé', async () => {
    const m = await monter();
    m.faux.echouerQuand((c) => c.includes('/default/contacts/'), 400);
    await expect(m.faire(creer(m))).rejects.toThrow(
      'Opportunité créée mais non rattachée au contact.',
    );
    const [, cree] = await m.db.select().from(s.opportunites).orderBy(s.opportunites.createdAt);
    expect(cree).toMatchObject({ titre: 'Bassin', entrepriseId: m.entreprise, contactId: null });
    expect(await m.db.select().from(s.affaireEntreprises)).toHaveLength(1);
    expect(await m.db.select().from(s.affaireContacts)).toHaveLength(0);
  });
});

describe('opportunité dont l’entreprise est refusée', () => {
  it('nomme le lien manquant et garde l’opportunité sans entreprise', async () => {
    const m = await monter();
    m.faux.echouerQuand((c) => c.includes('/default/companies/'), 400);
    await expect(
      m.faire({
        op: 'affaire.creer',
        titre: 'Bassin',
        entrepriseId: m.entreprise,
        contactId: m.contact,
        etape: 'rdv',
      }),
    ).rejects.toThrow('Opportunité créée mais non rattachée à l’entreprise.');
    const [, cree] = await m.db.select().from(s.opportunites).orderBy(s.opportunites.createdAt);
    expect(cree).toMatchObject({ titre: 'Bassin', entrepriseId: null });
    expect(await m.db.select().from(s.affaireEntreprises)).toHaveLength(0);
  });
});

describe('tâche d’une opportunité', () => {
  it('est associée à l’affaire', async () => {
    const m = await monter();
    await m.faire({
      op: 'tache.creer',
      titre: 'Chiffrer',
      type: 'tache',
      echeance: '2026-12-04T09:00:00Z',
      opportuniteId: m.affaire,
    });
    expect(m.faux.appels.at(-1)!.path).toMatch(/associations\/default\/deals\/20$/);
  });
});
