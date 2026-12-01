import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { fauxGoogle, type EvenementFaux } from '../../../test/faux-google.js';
import { createTestDb } from '../../../test/postgres.js';
import * as s from '../../db/schema.js';
import { syncAgenda } from './agenda.js';
import { createGoogleClient } from './client.js';

const bases: { close(): Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(bases.splice(0).map((b) => b.close()));
});

const ev = (id: string, o: Record<string, unknown> = {}): EvenementFaux => ({
  id,
  summary: `Réunion ${id}`,
  start: { dateTime: '2026-12-01T10:00:00+01:00' },
  end: { dateTime: '2026-12-01T11:00:00+01:00' },
  ...o,
});
const maintenant = new Date('2026-12-01T07:00:00Z');

async function monter(evenements: EvenementFaux[] = [ev('a')], page = 100) {
  const base = await createTestDb();
  bases.push(base);
  const faux = fauxGoogle({ agendas: { primary: evenements }, page });
  const client = createGoogleClient({
    clientId: 'id',
    clientSecret: 'change-me',
    lireRafraichissement: async () => 'rafraichir-change-me',
    fetch: faux.fetch,
  });
  const lire = (now = maintenant) => syncAgenda(base.db, client, { now: () => now });
  const rdv = async () =>
    (await base.db.select().from(s.rendezVous)).sort((x, y) => x.eventId.localeCompare(y.eventId));
  const etat = async (source: string) =>
    (await base.db.select().from(s.etatsSources).where(eq(s.etatsSources.source, source)))[0];
  return { db: base.db, faux, lire, rdv, etat };
}

describe('lecture de l’agenda', () => {
  it('demande l’agenda principal de J−7 à J+21, événements développés', async () => {
    const m = await monter();
    await m.lire();
    const u = new URL(m.faux.appels.find((a) => a.url.includes('/events'))!.url);
    expect(u.pathname).toBe('/calendar/v3/calendars/primary/events');
    expect(u.searchParams.get('singleEvents')).toBe('true');
    expect(u.searchParams.get('timeMin')).toBe('2026-11-23T23:00:00.000Z');
    expect(u.searchParams.get('timeMax')).toBe('2026-12-22T23:00:00.000Z');
    expect(m.faux.appels.every((a) => a.url.includes('oauth2') || a.method === 'GET')).toBe(true);
  });

  it('crée, met à jour, puis ne change rien', async () => {
    const m = await monter([
      ev('a', { location: 'Salle', hangoutLink: 'https://meet.example.com/x' }),
    ]);
    await m.lire();
    const [r] = await m.rdv();
    expect(r).toMatchObject({
      titre: 'Réunion a',
      lieu: 'Salle',
      lienVisio: 'https://meet.example.com/x',
      statut: 'a_venir',
      debut: new Date('2026-12-01T09:00:00Z'),
      source: 'google',
    });
    await m.lire();
    expect((await m.rdv())[0]!.updatedAt).toEqual(r!.updatedAt);
    m.faux.evenements('primary')[0]!.summary = 'Déplacée';
    await m.lire();
    expect((await m.rdv())[0]!.titre).toBe('Déplacée');
  });

  it('suit la pagination', async () => {
    const m = await monter([ev('a'), ev('b'), ev('c')], 2);
    expect((await m.lire()).lus).toBe(3);
    expect(await m.rdv()).toHaveLength(3);
  });

  it('annule sans supprimer, et ressuscite', async () => {
    const m = await monter([ev('a'), ev('b')]);
    await m.lire();
    const retire = m.faux.evenements('primary').splice(1, 1)[0]!;
    await m.lire();
    expect((await m.rdv()).map((r) => r.statut)).toEqual(['a_venir', 'annule']);
    m.faux.evenements('primary').push(retire);
    await m.lire();
    expect((await m.rdv()).map((r) => r.statut)).toEqual(['a_venir', 'a_venir']);
  });

  it('n’annule pas un événement sorti de la fenêtre', async () => {
    const m = await monter();
    await m.lire();
    m.faux.evenements('primary').splice(0, 1);
    await m.lire(new Date('2027-01-15T07:00:00Z'));
    expect((await m.rdv())[0]!.statut).toBe('a_venir');
  });

  it('marque journée entière, refusé et disponible', async () => {
    const m = await monter([
      ev('a', { start: { date: '2026-12-01' }, end: { date: '2026-12-02' } }),
      ev('b', {
        attendees: [{ email: 'moi@example.com', self: true, responseStatus: 'declined' }],
      }),
      ev('c', { transparency: 'transparent' }),
    ]);
    await m.lire();
    const [a, b, c] = await m.rdv();
    expect(a).toMatchObject({ journeeEntiere: true, debut: new Date('2026-11-30T23:00:00Z') });
    expect(b).toMatchObject({ refuse: true, participants: [] });
    expect(c).toMatchObject({ disponible: true });
  });

  it('rapproche les invités par adresse et garde les liaisons manuelles', async () => {
    const m = await monter([
      ev('a', {
        attendees: [{ email: 'lou@example.com'.toUpperCase() }, { email: 'inconnu@example.com' }],
      }),
    ]);
    const [e] = await m.db.insert(s.entreprises).values({ nom: 'Cave Fictive' }).returning();
    const [c] = await m.db
      .insert(s.contacts)
      .values({ nom: 'Lou', email: 'lou@example.com', entrepriseId: e!.id })
      .returning();
    const [autre] = await m.db.insert(s.contacts).values({ nom: 'Noa' }).returning();
    await m.lire();
    const [r] = await m.rdv();
    expect(await m.db.select().from(s.rdvContacts)).toMatchObject([
      { contactId: c!.id, rendezVousId: r!.id },
    ]);
    expect(await m.db.select().from(s.rdvEntreprises)).toMatchObject([{ entrepriseId: e!.id }]);
    await m.db.insert(s.rdvContacts).values({ rendezVousId: r!.id, contactId: autre!.id });
    m.faux.evenements('primary')[0]!.attendees = [];
    await m.lire();
    expect(await m.db.select().from(s.rdvContacts)).toMatchObject([{ contactId: autre!.id }]);
    expect(await m.db.select().from(s.rdvEntreprises)).toHaveLength(0);
  });

  it('laisse la base intacte après une erreur en page 2 et note la source', async () => {
    const m = await monter([ev('a'), ev('b'), ev('c')], 2);
    await m.db.insert(s.etatsSources).values({ source: 'hubspot', erreur: null });
    await m.lire();
    m.faux.evenements('primary')[0]!.summary = 'Changée';
    m.faux.echouer((c) => c.includes('pageToken=2'), 500);
    const r = await m.lire(new Date('2026-12-01T09:00:00Z'));
    expect(r.erreurs.join(' ')).toContain('500');
    expect((await m.rdv())[0]!.titre).toBe('Réunion a');
    expect(await m.etat('google')).toMatchObject({
      dernierSucces: maintenant,
      erreur: expect.stringContaining('500'),
    });
    expect((await m.etat('hubspot'))!.erreur).toBeNull();
  });

  it('dit de reconnecter quand l’accès est retiré', async () => {
    const m = await monter();
    m.faux.revoquer();
    await m.lire();
    expect((await m.etat('google'))!.erreur).toContain('Reconnectez Google');
  });
});
