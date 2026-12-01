import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { fermer, le, monter } from '../../test/montage-relances.js';
import type { Formulaire } from '../captures/note.js';
import * as s from '../db/schema.js';

afterEach(fermer);
const formulaire: Formulaire = {
  note: true,
  resume: 'Point fait.',
  participants: ['Alix Modèle'],
  pointsCles: [],
  decisions: [],
  engagements: [
    { cle: 'a', sens: 'nous', texte: 'Envoyer le protocole', echeance: '2026-12-04', tache: true },
    { cle: 'b', sens: 'nous', texte: 'Relire', echeance: null, tache: false },
    {
      cle: 'c',
      sens: 'eux',
      texte: 'Transmettre le calendrier',
      echeance: '2026-12-11',
      tache: false,
    },
  ],
  suite: { titre: 'Relancer le laboratoire', type: 'appel', jour: '2027-03-15' },
};

async function preparer(o: { reel?: boolean; fiche?: boolean; rdv?: boolean } = {}) {
  const m = await monter(o.reel === undefined ? {} : { reel: o.reel });
  const e = await m.organisation('Labo Fictif');
  m.connue('companies', e.sourceId);
  let rendezVousId: string | undefined;
  if (o.rdv) {
    const [r] = await m.db
      .insert(s.rendezVous)
      .values({ eventId: 'e1', titre: 'Point technique' })
      .returning();
    rendezVousId = r!.id;
  }
  const capture = (
    await m.post('/api/captures', {
      type: 'compte_rendu',
      texte: 'Vu Alix.',
      ...(o.fiche === false ? {} : { entrepriseId: e.id }),
      ...(rendezVousId ? { rendezVousId } : {}),
    })
  ).corps;
  const valider = (f: Partial<Formulaire> = {}, version = 1) =>
    m.post(`/api/captures/${capture.id}/valider`, {
      version,
      formulaire: { ...formulaire, ...f },
    });
  const lire = async () =>
    (await m.db.select().from(s.captures).where(eq(s.captures.id, capture.id)))[0]!;
  const posts = (type: string) =>
    m.faux.appels.filter((a) => a.method === 'POST' && a.path === `/crm/v3/objects/${type}`);
  return { ...m, e, capture, rendezVousId, valider, lire, posts };
}

describe('validation', () => {
  it('écrit la note puis les tâches, garde les engagements et referme', async () => {
    const m = await preparer({ rdv: true });
    const r = await m.valider();
    expect(r.corps).toEqual({
      simulation: false,
      traitee: true,
      noteEcrite: true,
      tachesCreees: 2,
      echecs: [],
      avertissements: [],
    });
    expect(m.ecritures()[0]!.path).toBe('/crm/v3/objects/notes');
    expect(m.posts('notes')).toHaveLength(1);
    expect(m.posts('tasks')).toHaveLength(2);
    const taches = await m.db.select().from(s.taches);
    expect(taches.map((t) => [t.titre, t.canal, t.echeance, t.entrepriseId])).toEqual(
      expect.arrayContaining([
        ['Envoyer le protocole', 'tache', le('2026-12-04'), m.e.id],
        ['Relancer le laboratoire', 'appel', le('2027-03-15'), m.e.id],
      ]),
    );
    const engagements = await m.db.select().from(s.engagements);
    expect(engagements).toHaveLength(3);
    const envoyer = engagements.find((x) => x.texte === 'Envoyer le protocole')!;
    expect(envoyer).toMatchObject({
      sens: 'nous',
      echeance: '2026-12-04',
      entrepriseId: m.e.id,
      captureId: m.capture.id,
      rendezVousId: m.rendezVousId,
    });
    expect(envoyer.tacheId).toBe(taches.find((t) => t.titre === 'Envoyer le protocole')!.id);
    expect((await m.lire()).traiteeLe).not.toBeNull();
    const [rdv] = await m.db.select().from(s.rendezVous);
    expect(rdv!.compteRendu).toContain('Point technique');
    expect(rdv!.compteRenduAt).not.toBeNull();
  });

  it('n’écrit ni ne referme quand les écritures sont fermées, mais garde le formulaire', async () => {
    const m = await preparer({ reel: false });
    const r = await m.valider();
    expect(r.corps).toMatchObject({ simulation: true, traitee: false, tachesCreees: 0 });
    expect(m.faux.appels).toEqual([]);
    expect(await m.db.select().from(s.engagements)).toEqual([]);
    expect(await m.lire()).toMatchObject({ traiteeLe: null, brouillon: formulaire });
  });

  it('reprend après une tâche refusée sans doubler la note ni les tâches', async () => {
    const m = await preparer();
    let n = 0;
    m.faux.echouerQuand((c) => c === '/crm/v3/objects/tasks' && n++ === 0, 400);
    const premier = await m.valider();
    expect(premier.corps).toMatchObject({ traitee: false, noteEcrite: true, tachesCreees: 1 });
    expect(premier.corps.echecs).toHaveLength(1);
    expect(await m.db.select().from(s.engagements)).toEqual([]);
    const second = await m.valider();
    expect(second.corps).toMatchObject({ traitee: true, tachesCreees: 1, avertissements: [] });
    expect(m.posts('notes')).toHaveLength(1);
    expect(await m.db.select().from(s.taches)).toHaveLength(2);
    expect(await m.db.select().from(s.engagements)).toHaveLength(3);
  });

  it('reconnaît une tâche déjà écrite quand le formulaire a été refait', async () => {
    const m = await preparer();
    let n = 0;
    // The first task passes, the follow-up fails.
    m.faux.echouerQuand((c) => c === '/crm/v3/objects/tasks' && ++n === 2, 400);
    expect((await m.valider()).corps).toMatchObject({ traitee: false, tachesCreees: 1 });
    const refaits = formulaire.engagements.map((x) => ({ ...x, cle: `neuf-${x.cle}` }));
    const r = await m.valider({ engagements: refaits });
    expect(r.corps).toMatchObject({ traitee: true, tachesCreees: 1, avertissements: [] });
    expect(await m.db.select().from(s.taches)).toHaveLength(2);
    const envoyer = (await m.db.select().from(s.engagements)).find(
      (x) => x.texte === 'Envoyer le protocole',
    );
    expect(envoyer!.tacheId).not.toBeNull();
  });

  it('s’arrête quand la note échoue', async () => {
    const m = await preparer();
    m.faux.echouer('/crm/v3/objects/notes', 400, 1);
    expect((await m.valider()).statut).toBe(502);
    expect(m.posts('tasks')).toEqual([]);
    expect((await m.lire()).traiteeLe).toBeNull();
  });

  it('ne recrée pas une note restée sans rattachement', async () => {
    const m = await preparer();
    m.faux.echouerQuand((c) => c.startsWith('/crm/v4/objects/notes'), 400, 1);
    const premier = await m.valider();
    expect(premier.statut).toBe(502);
    expect(premier.corps.error).toContain('non rattachée');
    expect((await m.valider()).corps.traitee).toBe(true);
    expect(m.posts('notes')).toHaveLength(1);
  });

  it('n’écrit qu’une fois quand deux validations arrivent ensemble', async () => {
    const m = await preparer();
    const r = await Promise.all([m.valider(), m.valider()]);
    expect(r.map((x) => x.statut).sort()).toEqual([200, 409]);
    expect(m.posts('notes')).toHaveLength(1);
    expect(m.posts('tasks')).toHaveLength(2);
  });

  it('ne réécrit pas ce qui a changé après écriture, et le dit', async () => {
    const m = await preparer();
    m.faux.echouerQuand((c) => c === '/crm/v3/objects/tasks', 400, 1);
    // The first task fails; the note is written.
    await m.valider({ suite: null });
    const r = await m.valider({ suite: null, resume: 'Résumé corrigé' });
    expect(r.corps.traitee).toBe(true);
    expect(r.corps.avertissements).toEqual([
      'La note était déjà écrite : corrigez-la dans HubSpot.',
    ]);
    expect(m.posts('notes')).toHaveLength(1);
  });

  it('crée des tâches sans note quand aucune fiche n’est rattachée', async () => {
    const m = await preparer({ fiche: false });
    expect((await m.valider()).statut).toBe(400);
    const r = await m.valider({ note: false });
    expect(r.corps).toMatchObject({ traitee: true, noteEcrite: false, tachesCreees: 2 });
    expect(m.posts('notes')).toEqual([]);
  });

  it.each([
    ['une tâche à une date passée', { suite: { titre: 'x', type: 'appel', jour: '2026-11-30' } }],
    [
      'une tâche pour l’autre partie',
      { engagements: [{ cle: 'x', sens: 'eux', texte: 't', echeance: '2026-12-04', tache: true }] },
    ],
    [
      'une tâche sans date',
      { engagements: [{ cle: 'x', sens: 'nous', texte: 't', echeance: null, tache: true }] },
    ],
    [
      'un engagement vide',
      { engagements: [{ cle: 'x', sens: 'nous', texte: ' ', echeance: null, tache: false }] },
    ],
    [
      'deux engagements de même clé',
      {
        engagements: [
          { cle: 'x', sens: 'nous', texte: 'a', echeance: null, tache: false },
          { cle: 'x', sens: 'nous', texte: 'b', echeance: null, tache: false },
        ],
      },
    ],
    ['rien à enregistrer', { note: false, suite: null, engagements: [] }],
  ] as [string, Partial<Formulaire>][])('refuse %s avant toute écriture', async (_, f) => {
    const m = await preparer();
    expect((await m.valider(f)).statut).toBe(400);
    expect(m.ecritures()).toEqual([]);
  });

  it('refuse une version dépassée', async () => {
    const m = await preparer();
    await m.patch(`/api/captures/${m.capture.id}`, { version: 1, texte: 'Corrigé' });
    expect((await m.valider()).statut).toBe(409);
    expect(m.ecritures()).toEqual([]);
  });
});
