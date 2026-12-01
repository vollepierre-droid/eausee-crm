import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { fermer, le, MAINTENANT, monter } from '../../test/montage-relances.js';
import * as s from '../db/schema.js';

afterEach(fermer);
type M = Awaited<ReturnType<typeof monter>>;

// An organisation with one contact and two due tasks, known by the fake HubSpot.
async function deuxTaches(m: M) {
  const e = await m.organisation('Cave Fictive');
  const c = await m.contact('Lou Maquette', { entrepriseId: e.id, email: 'lou@example.com' });
  const t1 = await m.tache('Écrire', { entrepriseId: e.id, echeance: le('2026-11-27') });
  const t2 = await m.tache('Confirmer', { contactId: c.id, echeance: le('2026-12-01') });
  m.connue('tasks', t1.sourceId);
  m.connue('tasks', t2.sourceId);
  return { e, c, t1, t2, cle: `entreprise:${e.id}`, taches: [t1.id, t2.id] };
}
// A cooling organisation: a line without any task.
async function froide(m: M) {
  const e = await m.organisation('Atelier Démo', { rythmeContactJours: 10 });
  await m.activite(le('2026-09-01'), { entrepriseId: e.id });
  return { cle: `entreprise:${e.id}`, taches: [] as string[] };
}
const file = async (m: M) => (await m.get('/api/relances')).corps.actions;
const faite = async (m: M, id: string) =>
  (await m.db.select().from(s.taches).where(eq(s.taches.id, id)))[0]!.faitAt !== null;
const posts = (m: M, type: string) =>
  m.faux.appels.filter((a) => a.method === 'POST' && a.path === `/crm/v3/objects/${type}`);

describe('conclure une action', () => {
  it('crée la suite avec ses rattachements, puis termine les tâches', async () => {
    const m = await monter();
    const d = await deuxTaches(m);
    const r = await m.post('/api/relances/conclure', {
      cle: d.cle,
      taches: d.taches,
      canal: 'email',
      suite: 0,
    });
    expect(r.corps).toEqual({
      simulation: false,
      terminees: 2,
      echecs: [],
      restantes: [],
      suiteCreee: true,
      noteCreee: false,
    });
    const ecrits = m.ecritures().map((a) => `${a.method} ${a.path.split('/')[4]}`);
    expect(ecrits[0]).toBe('POST tasks');
    expect(ecrits.slice(-2)).toEqual(['PATCH tasks', 'PATCH tasks']);
    const [suite] = await m.db
      .select()
      .from(s.taches)
      .where(eq(s.taches.titre, 'Relancer Lou Maquette · Cave Fictive'));
    expect(suite).toMatchObject({
      entrepriseId: d.e.id,
      contactId: d.c.id,
      canal: 'email',
      echeance: le('2026-12-08'),
    });
    expect(await file(m)).toEqual([]);
  });

  it('termine sans suite quand « Aucune suite » est choisie', async () => {
    const m = await monter();
    const d = await deuxTaches(m);
    const r = await m.post('/api/relances/conclure', {
      cle: d.cle,
      taches: d.taches,
      canal: 'email',
      suite: 2,
    });
    expect(r.corps).toMatchObject({ terminees: 2, suiteCreee: false });
    expect(posts(m, 'tasks')).toEqual([]);
  });

  it('ne repropose pas aussitôt une relation froide dont les tâches sont closes', async () => {
    const m = await monter();
    const e = await m.organisation('Atelier Démo', { rythmeContactJours: 10 });
    await m.activite(le('2026-09-01'), { entrepriseId: e.id });
    const t = await m.tache('Rappeler', { entrepriseId: e.id, echeance: le('2026-12-01') });
    m.connue('tasks', t.sourceId);
    await m.post('/api/relances/conclure', {
      cle: `entreprise:${e.id}`,
      taches: [t.id],
      canal: 'email',
      suite: 2,
    });
    expect(await file(m)).toEqual([]);
  });

  it.each([
    ['joint', true],
    ['sans_reponse', false],
    ['message', false],
  ])('appel « %s » : note écrite %s', async (resultat, note) => {
    const m = await monter();
    const d = await deuxTaches(m);
    const r = await m.post('/api/relances/conclure', {
      cle: d.cle,
      taches: d.taches,
      canal: 'appel',
      resultat,
      suite: 2,
    });
    expect(r.corps.noteCreee).toBe(note);
    expect(posts(m, 'notes')).toHaveLength(note ? 1 : 0);
  });

  it('refuse un appel sans résultat et un rang de suite inconnu', async () => {
    const m = await monter();
    const d = await deuxTaches(m);
    const corps = { cle: d.cle, taches: d.taches };
    expect(
      (await m.post('/api/relances/conclure', { ...corps, canal: 'appel', suite: 0 })).statut,
    ).toBe(400);
    expect(
      (await m.post('/api/relances/conclure', { ...corps, canal: 'email', suite: 9 })).statut,
    ).toBe(400);
    expect(m.ecritures()).toEqual([]);
  });

  it('retire de la file une action sans tâche une fois traitée', async () => {
    const m = await monter();
    const f = await froide(m);
    const r = await m.post('/api/relances/conclure', { ...f, canal: 'email', suite: 2 });
    expect(r.statut).toBe(200);
    expect(m.ecritures()).toEqual([]);
    expect(await file(m)).toEqual([]);
  });

  it('répond 409 sans écrire quand la ligne a changé', async () => {
    const m = await monter();
    const d = await deuxTaches(m);
    await m.db
      .update(s.taches)
      .set({ faitAt: le('2026-12-01') })
      .where(eq(s.taches.id, d.t1.id));
    const vue = await m.post('/api/relances/conclure', {
      cle: d.cle,
      taches: d.taches,
      canal: 'email',
      suite: 0,
    });
    const disparue = await m.post('/api/relances/conclure', {
      cle: 'entreprise:inconnue',
      taches: [],
      canal: 'email',
      suite: 0,
    });
    for (const r of [vue, disparue]) {
      expect(r).toEqual({
        statut: 409,
        corps: { error: 'Cette action a changé : rechargez la file.' },
      });
    }
    expect(m.ecritures()).toEqual([]);
  });

  it('ne touche pas une tâche arrivée après l’affichage', async () => {
    const m = await monter();
    const d = await deuxTaches(m);
    await m.post('/api/relances/conclure', {
      cle: d.cle,
      taches: [d.t1.id],
      canal: 'email',
      suite: 2,
    });
    expect(await faite(m, d.t1.id)).toBe(true);
    expect(await faite(m, d.t2.id)).toBe(false);
  });

  it('ne termine rien quand la suite échoue', async () => {
    const m = await monter();
    const d = await deuxTaches(m);
    m.faux.echouerQuand((c) => c === '/crm/v3/objects/tasks', 400, 1);
    const r = await m.post('/api/relances/conclure', {
      cle: d.cle,
      taches: d.taches,
      canal: 'email',
      suite: 0,
    });
    expect(r.statut).toBe(502);
    expect(m.faux.appels.filter((a) => a.method === 'PATCH')).toEqual([]);
    expect(await faite(m, d.t1.id)).toBe(false);
  });

  it('reprend après une clôture refusée sans seconde suite ni seconde note', async () => {
    const m = await monter();
    const d = await deuxTaches(m);
    m.faux.echouer(`/crm/v3/objects/tasks/${d.t2.sourceId}`, 400, 1);
    const corps = { cle: d.cle, canal: 'appel', resultat: 'joint', suite: 0 };
    const premier = await m.post('/api/relances/conclure', { ...corps, taches: d.taches });
    expect(premier.corps).toMatchObject({ terminees: 1, restantes: [d.t2.id] });
    expect(premier.corps.echecs).toHaveLength(1);
    const second = await m.post('/api/relances/conclure', {
      ...corps,
      taches: premier.corps.restantes,
    });
    expect(second.corps).toMatchObject({
      terminees: 1,
      echecs: [],
      suiteCreee: false,
      noteCreee: false,
    });
    expect(posts(m, 'tasks')).toHaveLength(1);
    expect(posts(m, 'notes')).toHaveLength(1);
    expect(await file(m)).toEqual([]);
  });

  it('simule sans écrire ni écarter quand les écritures sont fermées', async () => {
    const m = await monter({ reel: false });
    const f = await froide(m);
    const r = await m.post('/api/relances/conclure', { ...f, canal: 'email', suite: 0 });
    expect(r.corps.simulation).toBe(true);
    expect(m.faux.appels).toEqual([]);
    expect(await file(m)).toHaveLength(1);
  });
});

describe('reporter et écarter', () => {
  it('replanifie les tâches vues à la date demandée', async () => {
    const m = await monter();
    const d = await deuxTaches(m);
    const r = await m.post('/api/relances/reporter', { cle: d.cle, taches: d.taches, jours: 3 });
    expect(r.corps).toEqual({
      simulation: false,
      deplacees: 2,
      creee: false,
      echecs: [],
      restantes: [],
    });
    const [t] = await m.db.select().from(s.taches).where(eq(s.taches.id, d.t1.id));
    expect(t!.echeance).toEqual(le('2026-12-04'));
  });

  it('crée une tâche pour reporter une action qui n’en a pas', async () => {
    const m = await monter();
    const f = await froide(m);
    const r = await m.post('/api/relances/reporter', { ...f, jours: 7 });
    expect(r.corps).toMatchObject({ creee: true, deplacees: 0 });
    expect(posts(m, 'tasks')).toHaveLength(1);
    expect(await file(m)).toEqual([]);
  });

  it('refuse de reporter sans désigner les tâches d’une ligne qui en a', async () => {
    const m = await monter();
    const d = await deuxTaches(m);
    expect(
      (await m.post('/api/relances/reporter', { cle: d.cle, taches: [], jours: 1 })).statut,
    ).toBe(400);
    expect(m.ecritures()).toEqual([]);
  });

  it('écarte localement, même écritures fermées, les seules raisons de la ligne', async () => {
    const m = await monter({ reel: false });
    const f = await froide(m);
    const [a] = await file(m);
    const intrus = await m.post('/api/relances/ecarter', { cle: f.cle, empreintes: ['tache:x'] });
    expect(intrus.statut).toBe(409);
    const r = await m.post('/api/relances/ecarter', {
      cle: f.cle,
      empreintes: [a.raisons[0].empreinte],
    });
    expect(r.corps).toEqual({ ecartees: 1 });
    expect(await file(m)).toEqual([]);
    expect(m.faux.appels).toEqual([]);
  });
});

describe('retour dans la file', () => {
  // A clock the test moves forward.
  async function horloge() {
    let maintenant = MAINTENANT;
    const m = await monter({ now: () => maintenant });
    const avancer = (jours: number) =>
      (maintenant = new Date(MAINTENANT.getTime() + jours * 86_400_000));
    return { m, avancer };
  }

  it('repropose une relation froide traitée après un nouveau rythme sans échange', async () => {
    const { m, avancer } = await horloge();
    const f = await froide(m);
    await m.post('/api/relances/conclure', { ...f, canal: 'email', suite: 2 });
    avancer(9);
    expect(await file(m)).toEqual([]);
    avancer(11);
    expect(await file(m)).toHaveLength(1);
    await m.post('/api/relances/conclure', { ...f, canal: 'email', suite: 2 });
    expect(await file(m)).toEqual([]);
    avancer(22);
    expect(await file(m)).toHaveLength(1);
  });

  it('repropose une affaire traitée après le délai d’inactivité', async () => {
    const { m, avancer } = await horloge();
    const a = await m.affaire('Station');
    const cle = `affaire:${a.id}`;
    await m.post('/api/relances/conclure', { cle, taches: [], canal: 'email', suite: 2 });
    avancer(29);
    expect(await file(m)).toEqual([]);
    avancer(31);
    expect(await file(m)).toHaveLength(1);
  });

  it('garde écarté ce que le pilote a jugé non pertinent', async () => {
    const { m, avancer } = await horloge();
    const f = await froide(m);
    const [a] = await file(m);
    await m.post('/api/relances/ecarter', {
      cle: f.cle,
      empreintes: [a.raisons[0].empreinte],
    });
    avancer(90);
    expect(await file(m)).toEqual([]);
  });

  it('répond 409 quand aucune tâche n’a été vue sur une ligne qui en a', async () => {
    const m = await monter();
    const d = await deuxTaches(m);
    const r = await m.post('/api/relances/conclure', {
      cle: d.cle,
      taches: [],
      canal: 'email',
      suite: 0,
    });
    expect(r.statut).toBe(409);
    expect(m.ecritures()).toEqual([]);
  });
});
