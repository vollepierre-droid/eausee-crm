import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fermer, le, monter } from '../../test/montage-relances.js';
import * as s from '../db/schema.js';

afterEach(fermer);
type M = Awaited<ReturnType<typeof monter>>;

async function rendezVous(m: M) {
  const e = await m.organisation('Labo Fictif');
  const c = await m.contact('Alix Modèle', { entrepriseId: e.id });
  const [r] = await m.db
    .insert(s.rendezVous)
    .values({ eventId: 'e1', titre: 'Point technique', debut: le('2026-12-01', '10:00') })
    .returning();
  await m.db.insert(s.rdvEntreprises).values({ rendezVousId: r!.id, entrepriseId: e.id });
  await m.db.insert(s.rdvContacts).values({ rendezVousId: r!.id, contactId: c.id });
  return { e, c, r: r! };
}
const creer = (m: M, v: object) => m.post('/api/captures', { type: 'note', texte: 'Idée', ...v });

describe('captures', () => {
  it('enregistre un texte, même écritures fermées, sans rien envoyer', async () => {
    const m = await monter({ reel: false });
    const r = await creer(m, { texte: '  Rappeler la cave  ' });
    expect(r.corps).toMatchObject({
      texte: 'Rappeler la cave',
      version: 1,
      demande: 'aucune',
      organisation: null,
    });
    expect((await m.get('/api/captures')).corps).toHaveLength(1);
    expect(m.faux.appels).toEqual([]);
  });

  it('ne met jamais un texte dans le journal quand la base le refuse', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {});
    const m = await monter();
    // PostgreSQL refuses this character: the query fails with its parameters.
    const r = await creer(m, { texte: 'SECRET\u0000fictif' });
    expect(r.statut).toBe(500);
    expect(journal).toHaveBeenCalled();
    expect(journal.mock.calls.flat().join(' ')).not.toContain('SECRET');
    journal.mockRestore();
  });

  it('liste les captures non traitées, la plus récente d’abord', async () => {
    const m = await monter();
    const a = (await creer(m, { texte: 'A' })).corps;
    await m.db
      .update(s.captures)
      .set({ creeeLe: le('2026-11-30') })
      .where(eq(s.captures.id, a.id));
    await creer(m, { texte: 'B' });
    const textes = async () =>
      (await m.get('/api/captures')).corps.map((c: { texte: string }) => c.texte);
    expect(await textes()).toEqual(['B', 'A']);
    await m.post(`/api/captures/${a.id}/ecarter`, {});
    expect(await textes()).toEqual(['B']);
    expect(await m.db.select().from(s.captures)).toHaveLength(2);
  });

  it('refuse un texte vide, trop long ou une organisation inconnue', async () => {
    const m = await monter();
    expect((await creer(m, { texte: '   ' })).statut).toBe(400);
    expect((await creer(m, { texte: 'x'.repeat(20_001) })).statut).toBe(400);
    const inconnue = await creer(m, { entrepriseId: '00000000-0000-4000-8000-000000000000' });
    expect(inconnue.statut).toBe(404);
  });

  it('prend la fiche du rendez-vous pour son compte rendu', async () => {
    const m = await monter();
    const d = await rendezVous(m);
    const r = await creer(m, { type: 'compte_rendu', rendezVousId: d.r.id });
    expect(r.corps).toMatchObject({
      organisation: { id: d.e.id, nom: 'Labo Fictif' },
      contact: { id: d.c.id },
      rendezVous: { id: d.r.id, titre: 'Point technique' },
    });
    expect((await m.get(`/api/rendez-vous/${d.r.id}/compte-rendu`)).corps.id).toBe(r.corps.id);
  });

  it('ne remplace pas les notes d’un compte rendu déjà ouvert', async () => {
    const m = await monter();
    const d = await rendezVous(m);
    const v = { type: 'compte_rendu', rendezVousId: d.r.id };
    const [a, b] = await Promise.all([
      creer(m, { ...v, texte: 'Premières notes' }),
      creer(m, { ...v, texte: 'Autres notes' }),
    ]);
    expect(a.corps.id).toBe(b.corps.id);
    const encore = await creer(m, { ...v, texte: 'Écrasement' });
    expect(encore.corps.texte).toBe(a.corps.texte);
    expect(await m.db.select().from(s.captures)).toHaveLength(1);
  });

  it('répond null quand un rendez-vous n’a pas de compte rendu ouvert', async () => {
    const m = await monter();
    const d = await rendezVous(m);
    const r = await m.get(`/api/rendez-vous/${d.r.id}/compte-rendu`);
    expect(r).toEqual({ statut: 200, corps: null });
  });

  it('avance la version et oublie la proposition quand le texte ou la fiche change', async () => {
    const m = await monter();
    const e = await m.organisation('Cave Fictive');
    const c = (await creer(m, {})).corps;
    const preparer = () =>
      m.db
        .update(s.captures)
        .set({ demande: 'echec', erreur: 'panne' })
        .where(eq(s.captures.id, c.id));
    await preparer();
    const texte = await m.patch(`/api/captures/${c.id}`, { version: 1, texte: 'Autre' });
    expect(texte.corps).toMatchObject({ version: 2, demande: 'aucune', erreur: null });
    await preparer();
    const fiche = await m.patch(`/api/captures/${c.id}`, { version: 2, entrepriseId: e.id });
    expect(fiche.corps).toMatchObject({ version: 3, demande: 'aucune' });
  });

  it('garde la version quand seul le brouillon change, ou rien', async () => {
    const m = await monter();
    const c = (await creer(m, {})).corps;
    const r = await m.patch(`/api/captures/${c.id}`, {
      version: 1,
      texte: 'Idée',
      brouillon: { resume: 'x' },
    });
    expect(r.corps).toMatchObject({ version: 1, brouillon: { resume: 'x' } });
  });

  it('refuse une modification sur une version dépassée ou une capture traitée', async () => {
    const m = await monter();
    const c = (await creer(m, {})).corps;
    await m.patch(`/api/captures/${c.id}`, { version: 1, texte: 'Nouveau' });
    const vieux = await m.patch(`/api/captures/${c.id}`, { version: 1, texte: 'Écrasement' });
    expect(vieux.statut).toBe(409);
    await m.post(`/api/captures/${c.id}/ecarter`, {});
    expect((await m.patch(`/api/captures/${c.id}`, { version: 2, texte: 'x' })).statut).toBe(404);
  });
});
