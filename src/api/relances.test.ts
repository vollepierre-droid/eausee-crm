import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { fauxGoogle } from '../../test/faux-google.js';
import { fermer, le, monter } from '../../test/montage-relances.js';
import { createGoogleClient } from '../connecteurs/google/client.js';
import * as s from '../db/schema.js';

afterEach(fermer);

describe('lecture de la file', () => {
  it('renvoie les textes remplis pour chaque action', async () => {
    const m = await monter();
    const e = await m.organisation('Cave Fictive');
    const c = await m.contact('M. MAQUETTE Lou', { entrepriseId: e.id, email: 'lou@example.com' });
    await m.activite(le('2026-11-03'), { contactId: c.id });
    await m.tache('Rappeler', { contactId: c.id, canal: 'email', echeance: le('2026-12-01') });
    const { statut, corps } = await m.get('/api/relances');
    expect(statut).toBe(200);
    expect(corps).toMatchObject({ reportsJours: [1, 3, 7], dernierLot: null });
    const [a] = corps.actions;
    expect(a.mail.corps).toContain('Bonjour Lou,');
    expect(a.mail.corps).toContain('notre échange du 3 novembre');
    expect(a.appel.ouverture).toContain('Bonjour Lou,');
    expect(a.suites.email[0].titre).toBe('Relancer M. MAQUETTE Lou · Cave Fictive');
  });

  it('applique le propriétaire configuré', async () => {
    const m = await monter({ env: { HUBSPOT_PROPRIETAIRE_ID: '1' } });
    await m.tache('Autre', { echeance: le('2026-12-01'), proprietaire: '2' });
    expect((await m.get('/api/relances')).corps.actions).toEqual([]);
  });
});

async function avecGoogle(opts: { reel?: boolean; connecte?: boolean } = {}) {
  const google = fauxGoogle({
    mails: [
      {
        id: 'm1',
        de: 'lou@example.com',
        objet: 'Devis',
        extrait: 'Merci',
        le: '2026-11-03T10:00:00Z',
      },
    ],
  });
  const client = createGoogleClient({
    clientId: 'id',
    clientSecret: 'change-me',
    lireRafraichissement: async () => 'rafraichir-change-me',
    fetch: google.fetch,
  });
  const m = await monter({
    ...(opts.reel === undefined ? {} : { reel: opts.reel }),
    deps: { google: opts.connecte === false ? null : client },
  });
  const e = await m.organisation('Cave Fictive');
  const c = await m.contact('Lou Maquette', { entrepriseId: e.id, email: 'lou@example.com' });
  await m.activite(le('2026-11-03'), { contactId: c.id, resume: 'Visite faite' });
  await m.tache('Rappeler', { contactId: c.id, echeance: le('2026-12-01') });
  const cle = `entreprise:${e.id}`;
  const brouillon = () =>
    m.post('/api/relances/brouillon', {
      cle,
      adresse: 'lou@example.com',
      objet: 'Suite',
      corps: 'Bonjour',
    });
  const contexte = () => m.get(`/api/relances/contexte?cle=${cle}`);
  return { ...m, google, contact: c, brouillon, contexte };
}

describe('contexte et brouillon', () => {
  it('joint l’historique de la fiche et les derniers mails', async () => {
    const m = await avecGoogle();
    const { corps } = await m.contexte();
    expect(corps.historique).toEqual([{ date: '2026-11-03', type: 'note', texte: 'Visite faite' }]);
    expect(corps.mails).toMatchObject([{ objet: 'Devis' }]);
    expect(corps.erreurMails).toBeNull();
  });
  it('garde l’historique quand Gmail refuse ou n’est pas connecté', async () => {
    const m = await avecGoogle();
    m.google.echouer((c) => c.startsWith('/gmail'), 403);
    const refus = (await m.contexte()).corps;
    expect(refus.mails).toBeNull();
    expect(refus.erreurMails).toContain('reconnectez Google');
    expect(refus.historique).toHaveLength(1);
    const sans = (await (await avecGoogle({ connecte: false })).contexte()).corps;
    expect(sans.erreurMails).toBe('Google n’est pas connecté.');
    expect(sans.historique).toHaveLength(1);
  });
  it('crée le brouillon pour l’adresse du contact', async () => {
    const m = await avecGoogle();
    expect((await m.brouillon()).corps).toEqual({ simulation: false });
    const brut = Buffer.from(m.google.brouillons[0]!.raw, 'base64url').toString('utf8');
    expect(brut).toContain('To: lou@example.com');
  });
  it('refuse un destinataire venu du navigateur', async () => {
    const m = await avecGoogle();
    const r = await m.post('/api/relances/brouillon', {
      cle: 'x',
      objet: 'Suite',
      corps: 'Bonjour',
      a: 'autre@example.com',
    });
    expect(r.statut).toBe(400);
  });
  it('refuse un brouillon quand l’adresse affichée n’est plus celle du contact', async () => {
    const m = await avecGoogle();
    await m.db
      .update(s.contacts)
      .set({ email: 'autre@example.com' })
      .where(eq(s.contacts.id, m.contact.id));
    expect((await m.brouillon()).statut).toBe(409);
    expect(m.google.appels).toEqual([]);
  });
  it('n’appelle pas Gmail quand les écritures sont fermées', async () => {
    const m = await avecGoogle({ reel: false });
    expect((await m.brouillon()).corps).toEqual({ simulation: true });
    expect(m.google.appels).toEqual([]);
  });
  it('répond 503 sans connexion Google', async () => {
    const m = await avecGoogle({ connecte: false });
    expect((await m.brouillon()).statut).toBe(503);
  });
});
