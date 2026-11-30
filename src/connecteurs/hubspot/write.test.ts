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
  const faire = (op: Operation, reel = true, baseLegale: string | null = 'Base de test') =>
    executer({ db, client, reel, baseLegale }, op);
  return { db, faux, faire, entreprise: e!.id, contact: c!.id, affaire: a!.id };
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
