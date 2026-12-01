import { afterEach, describe, expect, it } from 'vitest';
import { base, fermer, le, MAINTENANT } from '../../test/montage-relances.js';
import { charger } from '../crm/lectures.js';
import { construireFile } from './file.js';
import { chargerRelances } from './reglage.js';

afterEach(fermer);
const regles = chargerRelances(null);
type Base = Awaited<ReturnType<typeof base>>;
const file = async (
  b: Base,
  o: { ecartes?: string[]; proprietaire?: string; maintenant?: Date } = {},
) =>
  construireFile(await charger(b.db), {
    maintenant: o.maintenant ?? MAINTENANT,
    regles,
    ecartes: new Set(o.ecartes ?? []),
    proprietaire: o.proprietaire ?? null,
  });

describe('file des relances', () => {
  it('réunit deux tâches d’une organisation sur une ligne', async () => {
    const b = await base();
    const e = await b.organisation('Cave Fictive');
    const c = await b.contact('Lou Maquette', { entrepriseId: e.id, email: 'lou@example.com' });
    const t1 = await b.tache('Écrire', {
      entrepriseId: e.id,
      canal: 'email',
      echeance: le('2026-12-01'),
    });
    const t2 = await b.tache('Appeler', {
      contactId: c.id,
      canal: 'appel',
      echeance: le('2026-11-27'),
    });
    const r = await file(b);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({
      cle: `entreprise:${e.id}`,
      organisation: 'Cave Fictive',
      contact: { nom: 'Lou Maquette', email: 'lou@example.com' },
      canal: 'appel',
      source: 'retard',
      taches: [t2.id, t1.id],
    });
    expect(r[0]!.raisons.map((x) => [x.empreinte, x.jours])).toEqual([
      [`tache:${t2.id}`, 4],
      [`tache:${t1.id}`, 0],
    ]);
  });

  it('classe retards, jour, refroidissement, affaires, puis retards anciens', async () => {
    const b = await base();
    const creer = async (nom: string, jour: string | null, v = {}) => {
      const e = await b.organisation(nom, v);
      if (jour) await b.tache(`Tâche ${nom}`, { entrepriseId: e.id, echeance: le(jour) });
      return e;
    };
    await creer('Ancienne', '2026-10-01');
    await creer('Retard court', '2026-11-30');
    await creer('Retard long', '2026-11-10');
    const basse = await creer('Jour basse', null);
    await b.tache('B', { entrepriseId: basse.id, echeance: le('2026-12-01'), priorite: 'basse' });
    const haute = await creer('Jour haute', null);
    await b.tache('H', { entrepriseId: haute.id, echeance: le('2026-12-01'), priorite: 'haute' });
    const froide = await creer('Froide', null, { rythmeContactJours: 30 });
    await b.activite(le('2026-10-01'), { entrepriseId: froide.id });
    const dormante = await creer('Dormante', null);
    await b.affaire('Station', {
      entrepriseId: dormante.id,
      derniereActivite: le('2026-09-01'),
    });
    expect((await file(b)).map((a) => [a.organisation, a.source])).toEqual([
      ['Retard long', 'retard'],
      ['Retard court', 'retard'],
      ['Jour haute', 'jour'],
      ['Jour basse', 'jour'],
      ['Froide', 'froide'],
      ['Dormante', 'affaire'],
      ['Ancienne', 'retard'],
    ]);
  });

  it('ignore une organisation dont la seule tâche est à venir', async () => {
    const b = await base();
    const e = await b.organisation('Planifiée', { rythmeContactJours: 10 });
    await b.activite(le('2026-09-01'), { entrepriseId: e.id });
    await b.affaire('Station', { entrepriseId: e.id });
    await b.tache('Plus tard', { entrepriseId: e.id, echeance: le('2026-12-15') });
    expect(await file(b)).toEqual([]);
  });

  it('cache une raison écartée jusqu’à un nouvel échange ou une nouvelle tâche', async () => {
    const b = await base();
    const e = await b.organisation('Froide', { rythmeContactJours: 10 });
    await b.activite(le('2026-10-01'), { entrepriseId: e.id });
    const [action] = await file(b);
    expect(action!.raisons[0]!.empreinte).toBe(`froide:${e.id}:2026-10-01`);
    const ecartes = [action!.raisons[0]!.empreinte];
    expect(await file(b, { ecartes })).toEqual([]);
    await b.activite(le('2026-11-01'), { entrepriseId: e.id });
    expect(await file(b, { ecartes })).toHaveLength(1);

    const t = await b.tache('Rappeler', { entrepriseId: e.id, echeance: le('2026-12-01') });
    const [avecTache] = await file(b, { ecartes });
    expect(avecTache!.taches).toEqual([t.id]);
  });

  it('écarte les tâches d’un autre utilisateur quand le pilote est identifié', async () => {
    const b = await base();
    for (const [nom, proprietaire] of [
      ['Mienne', '1'],
      ['Autre', '2'],
      ['Libre', null],
    ] as const) {
      const e = await b.organisation(nom, { rythmeContactJours: 10 });
      await b.activite(le('2026-09-01'), { entrepriseId: e.id });
      await b.tache(nom, { entrepriseId: e.id, echeance: le('2026-12-01'), proprietaire });
    }
    expect((await file(b, { proprietaire: '1' })).map((a) => a.organisation)).toEqual([
      'Libre',
      'Mienne',
    ]);
    expect(await file(b)).toHaveLength(3);
  });

  it('écarte une affaire close, hors pipeline ou récemment active', async () => {
    const b = await base();
    const e = await b.organisation('Cave');
    await b.affaire('Close', { entrepriseId: e.id, clos: 'perdu' });
    await b.affaire('Ailleurs', { entrepriseId: e.id, horsPipeline: true });
    await b.affaire('Active', { entrepriseId: e.id, derniereActivite: le('2026-11-20') });
    expect(await file(b)).toEqual([]);
    const a = await b.affaire('Sans activité');
    const [action] = await file(b);
    expect(action).toMatchObject({
      cle: `affaire:${a.id}`,
      organisation: 'Sans activité',
      opportuniteId: a.id,
      contact: null,
      canal: 'email',
    });
    expect(action!.raisons[0]!.empreinte).toBe(`affaire:${a.id}:aucun`);
  });

  it('garde une tâche sans organisation ni contact, et ignore les tâches faites', async () => {
    const b = await base();
    const t = await b.tache('Seule', { echeance: le('2026-12-01') });
    await b.tache('Faite', { echeance: le('2026-12-01'), faitAt: le('2026-12-01') });
    expect(await file(b)).toMatchObject([{ cle: `tache:${t.id}`, organisation: 'Seule' }]);
  });

  it('propose d’appeler un contact joignable seulement par téléphone', async () => {
    const b = await base();
    const e = await b.organisation('Atelier', { rythmeContactJours: 10 });
    await b.contact('Yaël Modèle', { entrepriseId: e.id, telephone: '06 39 98 01 01' });
    await b.activite(le('2026-09-01'), { entrepriseId: e.id });
    expect(await file(b)).toMatchObject([
      { canal: 'appel', contact: { nom: 'Yaël Modèle' }, dernierEchange: '2026-09-01' },
    ]);
  });
});
