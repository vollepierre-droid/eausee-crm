import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { fermer, le, monter } from '../../test/montage-relances.js';
import * as s from '../db/schema.js';

afterEach(fermer);
type M = Awaited<ReturnType<typeof monter>>;

async function lignes(m: M, nombre: number) {
  const taches = [];
  const cles = [];
  for (let i = 0; i < nombre; i++) {
    const e = await m.organisation(`Organisation ${String.fromCharCode(65 + i)}`);
    const t = await m.tache('Rappeler', { entrepriseId: e.id, echeance: le('2026-12-01') });
    m.connue('tasks', t.sourceId);
    taches.push(t);
    cles.push(`entreprise:${e.id}`);
  }
  return { cles, taches };
}
const echeance = async (m: M, id: string) =>
  (await m.db.select().from(s.taches).where(eq(s.taches.id, id)))[0]!.echeance;
async function ventiler(m: M, cles: string[]) {
  const vu = await m.post('/api/relances/ventiler', { cles, apercu: true });
  const { taches, repartition } = vu.corps;
  return m.post('/api/relances/ventiler', { cles, apercu: false, taches, repartition });
}
const annuler = (m: M, lot: string) => m.post('/api/relances/ventiler/annuler', { lot });

describe('ventiler la file', () => {
  it('montre un aperçu sans rien écrire', async () => {
    const m = await monter();
    const { cles, taches } = await lignes(m, 6);
    const r = await m.post('/api/relances/ventiler', { cles, apercu: true });
    expect(r.corps).toMatchObject({ apercu: true, lot: null, deplacees: 0, sansTache: [] });
    expect(r.corps.repartition.map((j: { cles: string[] }) => j.cles.length)).toEqual([4, 2]);
    expect(r.corps.taches.sort()).toEqual(taches.map((t) => t.id).sort());
    expect(m.faux.appels).toEqual([]);
    expect(await m.db.select().from(s.reports)).toEqual([]);
  });

  it('compte les rendez-vous et les tâches déjà prévues', async () => {
    const m = await monter();
    const { cles } = await lignes(m, 2);
    await m.db.insert(s.rendezVous).values({
      eventId: 'e1',
      titre: 'Journée prise',
      debut: le('2026-12-02', '08:00'),
      fin: le('2026-12-02', '19:00'),
    });
    await m.tache('Longue', { echeance: le('2026-12-03'), dureeMinutes: 600 });
    const r = await m.post('/api/relances/ventiler', { cles, apercu: true });
    expect(r.corps.repartition.map((j: { jour: string }) => j.jour)).toEqual(['2026-12-04']);
  });

  it('déplace les tâches à l’heure de report et retient le lot', async () => {
    const m = await monter();
    const { cles, taches } = await lignes(m, 2);
    const r = await ventiler(m, cles);
    expect(r.corps).toMatchObject({ simulation: false, deplacees: 2, echecs: [] });
    expect(await echeance(m, taches[0]!.id)).toEqual(le('2026-12-02'));
    expect((await m.get('/api/relances')).corps.dernierLot).toEqual({
      id: r.corps.lot,
      deplacees: 2,
    });
  });

  it('n’écrit ni ne retient rien quand les écritures sont fermées', async () => {
    const m = await monter({ reel: false });
    const { cles } = await lignes(m, 2);
    const r = await ventiler(m, cles);
    expect(r.corps).toMatchObject({ simulation: true, lot: null, deplacees: 0 });
    expect(m.faux.appels).toEqual([]);
    expect(await m.db.select().from(s.reports)).toEqual([]);
  });

  it('liste une action sans tâche sans la déplacer', async () => {
    const m = await monter();
    const e = await m.organisation('Atelier', { rythmeContactJours: 10 });
    await m.activite(le('2026-09-01'), { entrepriseId: e.id });
    const r = await ventiler(m, [`entreprise:${e.id}`]);
    expect(r.corps).toMatchObject({ sansTache: [`entreprise:${e.id}`], repartition: [] });
    expect(m.ecritures()).toEqual([]);
  });

  it('refuse une confirmation quand une tâche est arrivée depuis l’aperçu', async () => {
    const m = await monter();
    const { cles, taches } = await lignes(m, 1);
    await m.tache('Nouvelle', {
      entrepriseId: taches[0]!.entrepriseId,
      echeance: le('2026-12-01'),
    });
    const r = await m.post('/api/relances/ventiler', {
      cles,
      apercu: false,
      taches: [taches[0]!.id],
    });
    expect(r.statut).toBe(409);
    expect(m.ecritures()).toEqual([]);
  });

  it('refuse d’écrire d’autres jours que ceux de l’aperçu', async () => {
    const m = await monter();
    const { cles } = await lignes(m, 2);
    const vu = await m.post('/api/relances/ventiler', { cles, apercu: true });
    await m.db.insert(s.rendezVous).values({
      eventId: 'e1',
      titre: 'Arrivé depuis',
      debut: le('2026-12-02', '08:00'),
      fin: le('2026-12-02', '19:00'),
    });
    const { taches, repartition } = vu.corps;
    const r = await m.post('/api/relances/ventiler', {
      cles,
      apercu: false,
      taches,
      repartition,
    });
    expect(r.statut).toBe(409);
    expect(m.ecritures()).toEqual([]);
  });

  it('ne rend annulables que les écritures réussies', async () => {
    const m = await monter();
    const { cles, taches } = await lignes(m, 3);
    m.faux.echouer(`/crm/v3/objects/tasks/${taches[1]!.sourceId}`, 400, 1);
    const r = await ventiler(m, cles);
    expect(r.corps).toMatchObject({ deplacees: 2 });
    expect(r.corps.echecs).toHaveLength(1);
    const a = await annuler(m, r.corps.lot);
    expect(a.corps).toEqual({ simulation: false, remises: 2, ignorees: 0, echecs: [] });
    expect(await echeance(m, taches[0]!.id)).toEqual(le('2026-12-01'));
  });

  it('laisse une tâche déplacée ou terminée dans HubSpot depuis la ventilation', async () => {
    const m = await monter();
    const { cles, taches } = await lignes(m, 3);
    const r = await ventiler(m, cles);
    const distante = (i: number) =>
      m.faux.objets('tasks').find((o) => o.id === taches[i]!.sourceId)!.properties;
    distante(0).hs_timestamp = '2026-12-20T09:00:00.000Z';
    distante(1).hs_task_status = 'COMPLETED';
    const avant = m.ecritures().length;
    const a = await annuler(m, r.corps.lot);
    expect(a.corps).toMatchObject({ remises: 1, ignorees: 2 });
    expect(m.ecritures()).toHaveLength(avant + 1);
  });

  it('n’annule qu’une fois, et seulement le dernier lot', async () => {
    const m = await monter();
    const premier = await ventiler(m, (await lignes(m, 1)).cles);
    const e = await m.organisation('Seconde');
    const t = await m.tache('Rappeler', { entrepriseId: e.id, echeance: le('2026-12-01') });
    m.connue('tasks', t.sourceId);
    const second = await ventiler(m, [`entreprise:${e.id}`]);
    expect((await annuler(m, premier.corps.lot)).statut).toBe(409);
    expect((await annuler(m, second.corps.lot)).statut).toBe(200);
    expect((await annuler(m, second.corps.lot)).statut).toBe(409);
    expect((await m.get('/api/relances')).corps.dernierLot).toBeNull();
  });

  it('garde annulable une remise en échec', async () => {
    const m = await monter();
    const { cles, taches } = await lignes(m, 1);
    const r = await ventiler(m, cles);
    m.faux.echouerQuand((c) => c === `/crm/v3/objects/tasks/${taches[0]!.sourceId}`, 400, 1);
    const a = await annuler(m, r.corps.lot);
    expect(a.corps).toMatchObject({ remises: 0 });
    expect(a.corps.echecs).toHaveLength(1);
    expect((await annuler(m, r.corps.lot)).corps).toMatchObject({ remises: 1 });
  });
});
