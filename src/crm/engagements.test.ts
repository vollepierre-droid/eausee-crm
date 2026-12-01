import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { fermer, le, monter } from '../../test/montage-relances.js';
import * as s from '../db/schema.js';

afterEach(fermer);

async function preparer(o: { reel?: boolean } = {}) {
  const m = await monter(o);
  const e = await m.organisation('Labo Fictif');
  const c = await m.contact('Alix Modèle', { entrepriseId: e.id });
  const t = await m.tache('Envoyer', { entrepriseId: e.id, echeance: le('2026-12-04') });
  m.connue('tasks', t.sourceId);
  const ajouter = async (v: Partial<typeof s.engagements.$inferInsert>) =>
    (
      await m.db
        .insert(s.engagements)
        .values({ sens: 'nous', texte: 'x', entrepriseId: e.id, ...v })
        .returning()
    )[0]!;
  const fiche = async () => (await m.get(`/api/organisations/${e.id}`)).corps.engagements;
  const cocher = (id: string, fait = true) => m.post(`/api/engagements/${id}/fait`, { fait });
  const relire = async (id: string) =>
    (await m.db.select().from(s.engagements).where(eq(s.engagements.id, id)))[0]!;
  return { ...m, e, c, t, ajouter, fiche, cocher, relire };
}

describe('engagements', () => {
  it('liste sur la fiche ceux de l’organisation et de ses personnes, ouverts d’abord', async () => {
    const m = await preparer();
    await m.ajouter({ texte: 'Fait', faitAt: le('2026-11-20') });
    await m.ajouter({ texte: 'Sans date' });
    await m.ajouter({
      texte: 'En retard',
      echeance: '2026-11-30',
      entrepriseId: null,
      contactId: m.c.id,
      sens: 'eux',
    });
    await m.ajouter({ texte: 'Plus tard', echeance: '2026-12-04', tacheId: m.t.id });
    const autre = await m.organisation('Autre');
    await m.ajouter({ texte: 'Ailleurs', entrepriseId: autre.id });
    expect(
      (await m.fiche()).map((x: Record<string, unknown>) => [x.texte, x.fait, x.enRetard, x.tache]),
    ).toEqual([
      ['En retard', false, true, false],
      ['Plus tard', false, false, true],
      ['Sans date', false, false, false],
      ['Fait', true, false, false],
    ]);
  });

  it('tient pour fait un engagement dont la tâche est terminée dans HubSpot', async () => {
    const m = await preparer();
    const x = await m.ajouter({ tacheId: m.t.id });
    await m.db
      .update(s.taches)
      .set({ faitAt: le('2026-12-01') })
      .where(eq(s.taches.id, m.t.id));
    expect(await m.fiche()).toMatchObject([{ fait: true }]);
    const r = await m.cocher(x.id, false);
    expect(r.statut).toBe(400);
    expect(r.corps.error).toContain('HubSpot');
  });

  it('termine la tâche liée quand on coche', async () => {
    const m = await preparer();
    const x = await m.ajouter({ tacheId: m.t.id });
    expect((await m.cocher(x.id)).corps).toEqual({ simulation: false });
    expect(m.ecritures().map((a) => a.method)).toEqual(['PATCH']);
    expect((await m.relire(x.id)).faitAt).not.toBeNull();
  });

  it('ne change rien quand les écritures sont fermées et qu’une tâche est liée', async () => {
    const m = await preparer({ reel: false });
    const x = await m.ajouter({ tacheId: m.t.id });
    expect((await m.cocher(x.id)).corps).toEqual({ simulation: true });
    expect((await m.relire(x.id)).faitAt).toBeNull();
    expect(m.faux.appels).toEqual([]);
  });

  it('garde dans l’application la coche d’un engagement sans tâche, et la retire', async () => {
    const m = await preparer({ reel: false });
    const x = await m.ajouter({});
    expect((await m.cocher(x.id)).corps).toEqual({ simulation: false });
    expect((await m.relire(x.id)).faitAt).not.toBeNull();
    await m.cocher(x.id, false);
    expect((await m.relire(x.id)).faitAt).toBeNull();
    expect(m.faux.appels).toEqual([]);
  });

  it('garde l’engagement ouvert quand HubSpot refuse', async () => {
    const m = await preparer();
    const x = await m.ajouter({ tacheId: m.t.id });
    m.faux.echouer('/crm/v3/objects/tasks', 400, 1);
    expect((await m.cocher(x.id)).statut).toBe(502);
    expect((await m.relire(x.id)).faitAt).toBeNull();
  });

  it('répond 404 pour un engagement inconnu', async () => {
    const m = await preparer();
    expect((await m.cocher('00000000-0000-4000-8000-000000000000')).statut).toBe(404);
  });
});
