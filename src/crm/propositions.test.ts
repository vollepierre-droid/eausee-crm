import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { fermer, le, MAINTENANT, monter } from '../../test/montage-relances.js';
import * as s from '../db/schema.js';

afterEach(fermer);
const proposition = {
  resume: 'Point fait.',
  participants: [],
  pointsCles: [],
  decisions: [],
  engagements: [],
  suite: null,
};

async function preparer() {
  let maintenant = MAINTENANT;
  const m = await monter({ now: () => maintenant });
  const avancer = (secondes: number) =>
    (maintenant = new Date(maintenant.getTime() + secondes * 1000));
  const e = await m.organisation('Labo Fictif', { contexte: 'Montant confidentiel' });
  const c = await m.contact('Alix Modèle', {
    entrepriseId: e.id,
    fonction: 'Direction',
    email: 'alix@example.com',
    telephone: '06 39 98 00 07',
  });
  await m.affaire('Station', { entrepriseId: e.id, montant: 4321 });
  for (const [jour, resume] of [
    ['2026-11-01', 'Quatrième'],
    ['2026-11-02', 'Troisième'],
    ['2026-11-03', 'Deuxième'],
    ['2026-11-04', 'Premier'],
    ['2027-01-10', 'À venir'],
  ] as const) {
    await m.activite(le(jour), { contactId: c.id, resume });
  }
  const capture = (
    await m.post('/api/captures', { type: 'note', texte: 'Vu Alix.', entrepriseId: e.id })
  ).corps;
  const proposer = () => m.post(`/api/captures/${capture.id}/proposer`, {});
  const prendre = async () => (await m.post('/api/executant/prendre', {})).corps;
  const rendre = (v: object) =>
    m.post('/api/executant/rendre', { id: capture.id, version: 1, ...v });
  const lire = async () => (await m.get('/api/captures')).corps[0];
  return { ...m, avancer, e, c, capture, proposer, prendre, rendre, lire };
}

describe('demandes de proposition', () => {
  it('ne donne rien tant que le pilote n’a rien demandé', async () => {
    const m = await preparer();
    expect(await m.prendre()).toBeNull();
  });

  it('donne le texte et le contexte, sans adresse, téléphone ni montant', async () => {
    const m = await preparer();
    expect((await m.proposer()).corps.demande).toBe('en_attente');
    const d = await m.prendre();
    expect(d).toMatchObject({ id: m.capture.id, version: 1, schema: { type: 'object' } });
    expect(d.entree).not.toMatch(/@example\.com|06 39 98|4321|confidentiel/);
    const lu = JSON.parse(d.entree);
    expect(lu.texte).toBe('Vu Alix.');
    expect(lu.fiche.contacts).toEqual([{ nom: 'Alix Modèle', fonction: 'Direction' }]);
    expect(lu.fiche.echanges.map((x: { texte: string }) => x.texte)).toEqual([
      'Premier',
      'Deuxième',
      'Troisième',
    ]);
    expect((await m.lire()).demande).toBe('en_cours');
  });

  it('ne donne pas deux fois la même demande à deux prises simultanées', async () => {
    const m = await preparer();
    await m.proposer();
    const r = await Promise.all([m.prendre(), m.prendre()]);
    expect(r.filter(Boolean)).toHaveLength(1);
  });

  it('enregistre la proposition rendue', async () => {
    const m = await preparer();
    await m.proposer();
    await m.prendre();
    expect((await m.rendre({ proposition })).corps).toEqual({ accepte: true });
    expect(await m.lire()).toMatchObject({ demande: 'prete', proposition, texte: 'Vu Alix.' });
  });

  it('ignore une proposition rendue après une modification du texte', async () => {
    const m = await preparer();
    await m.proposer();
    await m.prendre();
    await m.patch(`/api/captures/${m.capture.id}`, { version: 1, texte: 'Corrigé' });
    expect((await m.rendre({ proposition })).corps).toEqual({ accepte: false });
    expect(await m.lire()).toMatchObject({ demande: 'aucune', proposition: null });
  });

  it.each([
    [{ proposition: { resume: 'x' } }, 'La réponse de Claude est inutilisable.'],
    [{ erreur: 'Claude n’est pas connecté.' }, 'Claude n’est pas connecté.'],
    [{}, 'La réponse de Claude est inutilisable.'],
  ])('garde le texte quand la réponse est %j', async (retour, message) => {
    const m = await preparer();
    await m.proposer();
    await m.prendre();
    await m.rendre(retour);
    expect(await m.lire()).toMatchObject({
      demande: 'echec',
      erreur: message,
      texte: 'Vu Alix.',
      proposition: null,
    });
    expect((await m.proposer()).corps).toMatchObject({ demande: 'en_attente', erreur: null });
  });

  it('déclare en échec une demande prise et non rendue après trois minutes', async () => {
    const m = await preparer();
    await m.proposer();
    await m.prendre();
    m.avancer(179);
    expect((await m.lire()).demande).toBe('en_cours');
    m.avancer(2);
    expect(await m.lire()).toMatchObject({
      demande: 'echec',
      erreur: 'Claude n’a pas répondu à temps.',
    });
    expect((await m.rendre({ proposition })).corps).toEqual({ accepte: false });
  });

  it('ne relance pas une demande déjà en cours', async () => {
    const m = await preparer();
    await m.proposer();
    await m.prendre();
    expect((await m.proposer()).corps.demande).toBe('en_cours');
    expect(await m.prendre()).toBeNull();
  });

  it('ignore une demande dont le texte a été écarté', async () => {
    const m = await preparer();
    await m.proposer();
    await m.post(`/api/captures/${m.capture.id}/ecarter`, {});
    expect(await m.prendre()).toBeNull();
  });

  it('dit si l’exécutant est là, y compris pendant qu’il travaille', async () => {
    const m = await preparer();
    const etat = async () => (await m.get('/api/executant')).corps;
    expect(await etat()).toEqual({ vu: null, disponible: false });
    await m.prendre();
    expect(await etat()).toMatchObject({ disponible: true });
    m.avancer(31);
    expect(await etat()).toMatchObject({ disponible: false });
    await m.proposer();
    await m.prendre();
    m.avancer(120);
    expect(await etat()).toMatchObject({ disponible: true });
  });

  it('joint les participants du rendez-vous par leur nom, jamais leur adresse', async () => {
    const m = await preparer();
    const [r] = await m.db
      .insert(s.rendezVous)
      .values({ eventId: 'e1', titre: 'Point', participants: ['alix@example.com'] })
      .returning();
    await m.db.insert(s.rdvContacts).values({ rendezVousId: r!.id, contactId: m.c.id });
    await m.db
      .update(s.captures)
      .set({ rendezVousId: r!.id })
      .where(eq(s.captures.id, m.capture.id));
    await m.proposer();
    const lu = JSON.parse((await m.prendre()).entree);
    expect(lu.fiche.rendezVous).toEqual({ titre: 'Point', participants: ['Alix Modèle'] });
  });
});
