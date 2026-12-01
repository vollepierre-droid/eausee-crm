import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { headers, maintenant, monter } from '../../test/montage-crm.js';
import * as s from '../db/schema.js';

// The shared set-up, completed so that records have several links.
async function monterCrm(opts: Parameters<typeof monter>[0] = {}) {
  const m = await monter(opts);
  const { db } = m;
  await db.insert(s.etapes).values([
    { id: 'offre', label: 'Offre', ordre: 1, probabilite: 50 },
    { id: 'signe', label: 'Signé', ordre: 2, clos: true, gagne: true, probabilite: 100 },
  ]);
  const [alix] = await db
    .insert(s.contacts)
    .values({ nom: 'Alix Démo', entrepriseId: m.cave, email: 'alix@example.com' })
    .returning();
  await db
    .insert(s.contactEntreprises)
    .values({ contactId: alix!.id, entrepriseId: m.cave, principal: true });
  const [seul] = await db
    .insert(s.contacts)
    .values({ nom: 'lou@example.com', email: 'lou@example.com' })
    .returning();
  const [extension] = await db
    .insert(s.opportunites)
    .values({
      titre: 'Extension',
      etape: 'offre',
      entrepriseId: m.cave,
      contactId: alix!.id,
      montant: 500,
    })
    .returning();
  await db
    .insert(s.affaireContacts)
    .values({ opportuniteId: m.affaire, contactId: alix!.id, principal: true });
  const [dehors] = await db
    .insert(s.opportunites)
    .values({ titre: 'Déplacée', etape: 'vieux', entrepriseId: m.cave, horsPipeline: true })
    .returning();
  const [orpheline] = await db
    .insert(s.opportunites)
    .values({ titre: 'Orpheline', etape: 'inconnue' })
    .returning();
  await db.insert(s.activites).values({
    type: 'note',
    titre: 'Sur extension',
    opportuniteId: extension!.id,
    at: new Date('2026-11-28T10:00:00Z'),
  });
  const [courriel] = await db
    .insert(s.activites)
    .values({ type: 'email', titre: 'À Alix', at: new Date('2026-11-29T10:00:00Z') })
    .returning();
  await db.insert(s.rattachements).values({
    objet: 'activite',
    ficheId: courriel!.id,
    cible: 'contact',
    cibleId: alix!.id,
  });
  await db.insert(s.taches).values({
    titre: 'Écrire à Alix',
    contactId: alix!.id,
    echeance: new Date('2026-12-02T09:00:00Z'),
  });
  await db.insert(s.taches).values([
    { titre: 'Chiffrer', opportuniteId: extension!.id, echeance: new Date('2026-12-04T09:00:00Z') },
    { titre: 'Faite', opportuniteId: extension!.id, faitAt: maintenant },
  ]);
  const [rdv] = await db
    .insert(s.rendezVous)
    .values({
      eventId: 'ev1',
      titre: 'Point extension',
      debut: new Date('2026-11-27T09:00:00Z'),
      fin: new Date('2026-11-27T10:00:00Z'),
      compteRendu: 'Fait',
    })
    .returning();
  const [annule] = await db
    .insert(s.rendezVous)
    .values({
      eventId: 'ev2',
      titre: 'Annulé',
      debut: new Date('2026-12-03T09:00:00Z'),
      fin: new Date('2026-12-03T10:00:00Z'),
      statut: 'annule',
    })
    .returning();
  await db.insert(s.rdvAffaires).values([
    { rendezVousId: rdv!.id, opportuniteId: extension!.id },
    { rendezVousId: annule!.id, opportuniteId: extension!.id },
  ]);
  return {
    ...m,
    alix: alix!.id,
    seul: seul!.id,
    extension: extension!.id,
    dehors: dehors!.id,
    orpheline: orpheline!.id,
  };
}
const noms = (liste: { nom: string }[]) => liste.map((x) => x.nom);
const titres = (liste: { titre: string }[]) => liste.map((x) => x.titre);

describe('fiche entreprise', () => {
  it('montre le contact principal et l’opportunité la plus avancée', async () => {
    const m = await monterCrm();
    const f = await m.get(`/api/entreprises/${m.cave}`);
    expect(f).toMatchObject({
      type: 'entreprise',
      id: m.cave,
      nom: 'Cave Fictive',
      position: { genre: 'etape', label: 'Offre' },
      entreprise: { nom: 'Cave Fictive', domaine: 'Commercial' },
    });
    expect(f.chaine).toEqual({
      entreprise: { principal: { id: m.cave, nom: 'Cave Fictive' }, autres: 0 },
      contact: { principal: { id: m.alix, nom: 'Alix Démo' }, autres: 1 },
      opportunite: { principal: { id: m.extension, nom: 'Extension' }, autres: 2 },
      activites: 3,
    });
    expect(noms(f.liens.contacts)).toEqual(['Alix Démo', 'Lou Maquette']);
    expect(noms(f.liens.opportunites)).toEqual(['Déplacée', 'Extension', 'Station']);
    expect(f.liens.entreprises).toEqual([]);
    expect(titres(f.activites)).toEqual(['Rappeler', 'Écrire à Alix', 'Chiffrer']);
    expect(f.reunions).toMatchObject([{ titre: 'Point extension', compteRendu: true }]);
  });

  it('a la même position dans la liste', async () => {
    const m = await monterCrm();
    const liste = await m.get('/api/entreprises');
    expect(liste[0]).toMatchObject({
      nom: 'Cave Fictive',
      position: { genre: 'etape', label: 'Offre' },
      opportunites: 2,
    });
    expect(noms(liste[0].contacts)).toEqual(['Alix Démo', 'Lou Maquette']);
    expect(liste[1]).toMatchObject({ position: { genre: 'gagnee' }, opportunites: 0 });
  });
});

describe('fiche contact', () => {
  it('réunit les opportunités directes et rattachées', async () => {
    const m = await monterCrm();
    const f = await m.get(`/api/contacts/${m.alix}`);
    expect(f.type).toBe('contact');
    expect(noms(f.liens.opportunites)).toEqual(['Extension', 'Station']);
    expect(f.chaine.entreprise.principal).toEqual({ id: m.cave, nom: 'Cave Fictive' });
    expect(f.chaine.contact).toEqual({ principal: { id: m.alix, nom: 'Alix Démo' }, autres: 0 });
    expect(f.contact).toMatchObject({ email: 'alix@example.com', incomplet: false });
  });

  it('limite activités, historique et réunions à ce qui le concerne', async () => {
    const m = await monterCrm();
    const lou = await m.get(`/api/contacts/${m.lou}`);
    expect(titres(lou.historique)).toEqual(['Ancien']);
    expect(lou.activites).toEqual([]);
    expect(lou.reunions).toEqual([]);
    const alix = await m.get(`/api/contacts/${m.alix}`);
    expect(titres(alix.historique)).toEqual(['À Alix']);
    expect(titres(alix.activites)).toEqual(['Écrire à Alix']);
  });

  it('signale les fiches à compléter', async () => {
    const m = await monterCrm();
    const liste = await m.get('/api/contacts');
    expect(noms(liste)).toEqual(['Alix Démo', 'Lou Maquette', 'lou@example.com']);
    expect(liste.map((c: { incomplet: boolean }) => c.incomplet)).toEqual([false, false, true]);
    const f = await m.get(`/api/contacts/${m.seul}`);
    expect(f.chaine.entreprise).toEqual({ principal: null, autres: 0 });
    expect(f.position).toEqual({ genre: 'aucune' });
  });
});

describe('fiche opportunité', () => {
  it('se limite à ce qui la concerne', async () => {
    const m = await monterCrm();
    const f = await m.get(`/api/opportunites/${m.extension}`);
    expect(f).toMatchObject({
      type: 'affaire',
      nom: 'Extension',
      opportunite: { titre: 'Extension', montant: 500, enRetard: false },
    });
    expect(titres(f.historique)).toEqual(['Sur extension']);
    expect(titres(f.activites)).toEqual(['Chiffrer']);
    expect(titres(f.reunions)).toEqual(['Point extension']);
  });

  it('s’ouvre sans entreprise ni contact', async () => {
    const m = await monterCrm();
    const f = await m.get(`/api/opportunites/${m.orpheline}`);
    expect(f.chaine.entreprise).toEqual({ principal: null, autres: 0 });
    expect(f.chaine.contact).toEqual({ principal: null, autres: 0 });
    expect(f.position).toEqual({ genre: 'etape', etapeId: 'inconnue', label: 'Autres' });
    expect(f.engagements).toEqual([]);
  });

  it('dit ce qui est hors du pipeline, et liste tout', async () => {
    const m = await monterCrm();
    const f = await m.get(`/api/opportunites/${m.dehors}`);
    expect(f.opportunite.horsPipeline).toBe(true);
    expect(f.position).toEqual({ genre: 'aucune' });
    const liste = await m.get('/api/opportunites');
    expect(titres(liste)).toEqual(['Ancienne', 'Déplacée', 'Extension', 'Orpheline', 'Station']);
    expect(liste[0].clos).toBe('gagne');
    expect(liste[4]).toMatchObject({
      entreprise: { nom: 'Cave Fictive' },
      contact: { nom: 'Alix Démo' },
      prochaineAction: { texte: 'Rappeler', date: '2026-11-20' },
      enRetard: true,
    });
  });
});

describe('adresses inconnues', () => {
  it.each(['entreprises', 'contacts', 'opportunites'])('404 sur %s', async (type) => {
    const m = await monterCrm();
    for (const id of ['00000000-0000-0000-0000-000000000000', 'abc']) {
      const r = await m.app.inject({ url: `/api/${type}/${id}`, headers });
      expect(r.statusCode).toBe(404);
      expect(r.json()).toEqual({ error: 'Fiche inconnue.' });
    }
  });

  it('donne les étapes dans l’ordre', async () => {
    const m = await monterCrm();
    const r = await m.get('/api/etapes');
    expect(r.map((e: { id: string }) => e.id)).toEqual(['rdv', 'offre', 'signe']);
  });
});

async function monterSemaine() {
  const m = await monterCrm();
  const heure = (j: string) => ({
    debut: new Date(`${j}T09:00:00Z`),
    fin: new Date(`${j}T10:00:00Z`),
  });
  const [visite] = await m.db
    .insert(s.rendezVous)
    .values({ eventId: 'ev3', titre: 'Visite', lieu: 'Atelier Démo', ...heure('2026-12-03') })
    .returning();
  const [libre] = await m.db
    .insert(s.rendezVous)
    .values({ eventId: 'ev4', titre: 'Plus tard', ...heure('2026-12-12') })
    .returning();
  await m.db.insert(s.rendezVous).values([
    { eventId: 'ev5', titre: 'Refusé', refuse: true, ...heure('2026-12-04') },
    { eventId: 'ev6', titre: 'Trop ancien', ...heure('2026-10-01') },
  ]);
  await m.db.insert(s.rdvEntreprises).values({ rendezVousId: visite!.id, entrepriseId: m.cave });
  await m.db.insert(s.rdvContacts).values({ rendezVousId: visite!.id, contactId: m.alix });
  await m.db.insert(s.engagements).values([
    { sens: 'nous', texte: 'Envoyer le plan', entrepriseId: m.cave },
    { sens: 'eux', texte: 'Déjà fait', entrepriseId: m.cave, faitAt: maintenant },
  ]);
  return { ...m, visite: visite!.id, libre: libre!.id };
}

describe('accueil', () => {
  it('donne les indicateurs', async () => {
    const m = await monterSemaine();
    const a = await m.get('/api/crm/accueil');
    // « Orpheline » has no meeting: it is at the Radar, not in the pipeline.
    expect(a.indicateurs).toMatchObject({
      ouvertes: 2,
      montant: 1500,
      pondere: 250,
      rdvSept: 1,
      prochainRdv: '2026-12-03T09:00:00.000Z',
      retards: 1,
    });
    expect(titres(a.prochains)).toEqual(['Visite', 'Plus tard']);
    expect(a.prochains[0].organisation).toBe('Cave Fictive');
  });

  it('porte la priorité réglée sur la fiche jusqu’à la ligne à traiter', async () => {
    const m = await monterSemaine();
    await m.envoyer('PUT', `/api/suivis/affaire/${m.affaire}`, { priorite: 'haute' });
    const a = await m.get('/api/crm/accueil');
    expect(a.priorites[0].cible).toMatchObject({ id: m.affaire, priorite: 'haute' });
    expect(a.priorites[1].cible.priorite).toBeNull();
  });

  it('suit les étapes ouvertes dans l’ordre, puis « Autres »', async () => {
    const m = await monterSemaine();
    const a = await m.get('/api/crm/accueil');
    expect(a.frise).toEqual([
      { id: 'rdv', label: 'Rendez-vous', nombre: 1, montant: 1000 },
      { id: 'offre', label: 'Offre', nombre: 1, montant: 500 },
    ]);
    expect(a.issues).toEqual({ gagnees: 1, perdues: 0 });
  });

  it('classe ce qui presse, une ligne par entreprise', async () => {
    const m = await monterSemaine();
    const a = await m.get('/api/crm/accueil');
    expect(a.priorites).toMatchObject([
      {
        motif: 'retard',
        texte: 'Rappeler',
        date: '2026-11-20',
        cible: { type: 'affaire', id: m.affaire, nom: 'Station', entrepriseId: m.cave },
      },
      { motif: 'sans_activite', cible: { id: m.orpheline } },
    ]);
  });
});

describe('recherche', () => {
  it('attend deux caractères', async () => {
    const m = await monterCrm();
    expect(await m.get('/api/recherche?q=c')).toEqual([]);
    expect(await m.get('/api/recherche')).toEqual([]);
  });

  it('ignore accents et casse, et trouve une adresse', async () => {
    const m = await monterCrm();
    await m.db.insert(s.entreprises).values({ nom: 'Étude Démo' });
    await m.db.insert(s.contactEmails).values({ contactId: m.lou, email: 'autre@example.org' });
    expect(noms(await m.get('/api/recherche?q=etude'))).toEqual(['Étude Démo']);
    expect(await m.get('/api/recherche?q=alix%40')).toMatchObject([
      { type: 'contact', id: m.alix, detail: 'Cave Fictive' },
    ]);
    expect(noms(await m.get('/api/recherche?q=autre%40'))).toEqual(['Lou Maquette']);
  });

  it('classe entreprises, contacts puis opportunités, huit au plus', async () => {
    const m = await monterCrm();
    await m.db.insert(s.opportunites).values({ titre: 'Bassin fictif', etape: 'rdv' });
    const r = await m.get('/api/recherche?q=fict');
    expect(r.map((x: { type: string }) => x.type)).toEqual(['entreprise', 'entreprise', 'affaire']);
    await m.db
      .insert(s.contacts)
      .values(Array.from({ length: 9 }, (_, i) => ({ nom: `Fictif ${i}` })));
    expect(await m.get('/api/recherche?q=fict')).toHaveLength(8);
  });
});

describe('activités', () => {
  it('range les tâches ouvertes par jour de Paris', async () => {
    const m = await monterCrm();
    const r = await m.get('/api/activites');
    expect(titres(r.enRetard)).toEqual(['Rappeler']);
    expect(titres(r.duJour)).toEqual(['Fournir']);
    expect(titres(r.aVenir)).toEqual(['Écrire à Alix', 'Chiffrer']);
  });
});

describe('rendez-vous', () => {
  it('liste trente jours de part et d’autre, et dit ce qui est lié', async () => {
    const m = await monterSemaine();
    const r = await m.get('/api/rendez-vous');
    expect(r.map((x: { titre: string; lie: boolean; compteRendu: boolean }) => x)).toMatchObject([
      { titre: 'Point extension', lie: true, compteRendu: true },
      { titre: 'Visite', lie: true, compteRendu: false },
      { titre: 'Plus tard', lie: false },
    ]);
  });

  it('prépare un rendez-vous', async () => {
    const m = await monterSemaine();
    const r = await m.get(`/api/rendez-vous/${m.visite}`);
    expect(r).toMatchObject({
      titre: 'Visite',
      lieu: 'Atelier Démo',
      lienVisio: null,
      entreprises: [{ id: m.cave, nom: 'Cave Fictive' }],
      contacts: [{ id: m.alix, nom: 'Alix Démo' }],
      opportunites: [],
      dernierEchange: { date: '2026-11-29', texte: 'À Alix' },
    });
    expect(r.engagements.map((e: { texte: string }) => e.texte)).toEqual(['Envoyer le plan']);
  });

  it.each(['00000000-0000-0000-0000-000000000000', 'abc'])('404 pour %s', async (id) => {
    const m = await monterCrm();
    const r = await m.app.inject({ url: `/api/rendez-vous/${id}`, headers });
    expect(r.statusCode).toBe(404);
  });

  it('marque les rendez-vous liés dans l’agenda', async () => {
    const m = await monterSemaine();
    const r = await m.get('/api/agenda?du=2026-12-01&au=2026-12-13');
    expect(r.rdv).toMatchObject([
      { titre: 'Visite', lie: true },
      { titre: 'Plus tard', lie: false },
    ]);
  });
});

const ouvrir = async (m: Awaited<ReturnType<typeof monterCrm>>) => {
  await m.envoyer('PUT', '/api/reglages/ecritures', { actif: true });
};

describe('création', () => {
  it('crée une entreprise puis une opportunité visible dans les fiches', async () => {
    const m = await monterCrm({ reel: true });
    await m.db
      .update(s.entreprises)
      .set({ source: 'hubspot', sourceId: '1' })
      .where(eq(s.entreprises.id, m.cave));
    await m.db
      .update(s.contacts)
      .set({ source: 'hubspot', sourceId: '10' })
      .where(eq(s.contacts.id, m.alix));
    await ouvrir(m);
    const societe = await m.envoyer('POST', '/api/entreprises', { nom: 'Atelier Démo' });
    expect(societe.statusCode).toBe(200);
    expect(societe.json()).toMatchObject({ simulation: false });
    const r = await m.envoyer('POST', '/api/opportunites', {
      titre: 'Filtration',
      entrepriseId: m.cave,
      contactId: m.alix,
      etape: 'offre',
    });
    expect(r.statusCode).toBe(200);
    for (const url of [`/api/entreprises/${m.cave}`, `/api/contacts/${m.alix}`]) {
      expect(noms((await m.get(url)).liens.opportunites)).toContain('Filtration');
    }
  });

  it('verrou fermé : simulation', async () => {
    const m = await monterCrm();
    const r = await m.envoyer('POST', '/api/entreprises', { nom: 'Atelier Démo' });
    expect(r.json()).toEqual({ simulation: true });
    expect(await m.get('/api/entreprises')).toHaveLength(2);
  });

  it('répond 502 quand HubSpot refuse', async () => {
    const m = await monterCrm({ reel: true });
    await ouvrir(m);
    m.faux.echouer('/crm/v3/objects/companies', 400);
    const r = await m.envoyer('POST', '/api/entreprises', { nom: 'Atelier Démo' });
    expect(r.statusCode).toBe(502);
    expect(await m.get('/api/entreprises')).toHaveLength(2);
  });

  it.each([
    ['/api/entreprises', { nom: '' }],
    ['/api/opportunites', { titre: 'X', entrepriseId: 'abc', etape: 'rdv' }],
    [
      '/api/opportunites',
      {
        titre: 'X',
        entrepriseId: '00000000-0000-0000-0000-000000000000',
        etape: 'rdv',
        montant: -1,
      },
    ],
  ])('400 sur %s %o', async (url, corps) => {
    const m = await monterCrm({ reel: true });
    expect((await m.envoyer('POST', url, corps)).statusCode).toBe(400);
  });

  it('accepte une activité sur une opportunité', async () => {
    const m = await monterCrm();
    await m.db
      .update(s.opportunites)
      .set({ source: 'hubspot', sourceId: '20' })
      .where(eq(s.opportunites.id, m.affaire));
    const r = await m.envoyer('POST', '/api/taches', {
      titre: 'Chiffrer',
      type: 'tache',
      echeance: '2026-12-04T09:00:00Z',
      opportuniteId: m.affaire,
    });
    expect(r.json()).toEqual({ simulation: true });
  });
});

describe('fiches déjà là', () => {
  const chercher = async (m: Awaited<ReturnType<typeof monterCrm>>, corps: object) =>
    noms((await m.envoyer('POST', '/api/doublons', corps)).json());

  it('trouve le même nom ou le même domaine', async () => {
    const m = await monterCrm();
    await m.db.insert(s.entreprises).values({ nom: 'Étude Démo', domaine: 'www.example.org' });
    expect(await chercher(m, { type: 'entreprise', nom: 'etude  demo' })).toEqual(['Étude Démo']);
    expect(
      await chercher(m, { type: 'entreprise', nom: 'Autre', site: 'https://example.org' }),
    ).toEqual(['Étude Démo']);
    expect(await chercher(m, { type: 'entreprise', nom: 'Autre' })).toEqual([]);
    expect(await chercher(m, { type: 'affaire', nom: 'STATION' })).toEqual(['Station']);
  });

  it('trouve la même adresse, principale ou secondaire', async () => {
    const m = await monterCrm();
    await m.db.insert(s.contactEmails).values({ contactId: m.lou, email: 'autre@example.org' });
    expect(await chercher(m, { type: 'contact', email: 'ALIX@example.com' })).toEqual([
      'Alix Démo',
    ]);
    expect(await chercher(m, { type: 'contact', email: 'autre@example.org' })).toEqual([
      'Lou Maquette',
    ]);
    expect(await chercher(m, { type: 'contact', nom: '', email: '' })).toEqual([]);
  });

  it('retrouve l’entreprise d’une adresse', async () => {
    const m = await monterCrm();
    await m.db
      .update(s.entreprises)
      .set({ domaine: 'example.com' })
      .where(eq(s.entreprises.id, m.cave));
    const pour = (email: string) =>
      m.get(`/api/entreprise-pour-adresse?email=${encodeURIComponent(email)}`);
    expect(await pour('x@example.com')).toEqual({
      entreprise: { id: m.cave, nom: 'Cave Fictive' },
      domaine: 'example.com',
    });
    expect(await pour('x@example.net')).toEqual({ entreprise: null, domaine: 'example.net' });
    expect(await pour(`x@${'gmail.com'}`)).toEqual({ entreprise: null, domaine: null });
  });
});

describe('profils, suivis et passages', () => {
  const profil = async (m: Awaited<ReturnType<typeof monterCrm>>, nom = 'Profil Un') =>
    (await m.envoyer('POST', '/api/profils', { nom })).json() as { id: string; nom: string };

  it('crée, liste et désactive un profil', async () => {
    const m = await monterCrm();
    expect((await m.envoyer('POST', '/api/profils', { nom: '  ' })).statusCode).toBe(400);
    const p = await profil(m);
    expect(p).toMatchObject({ nom: 'Profil Un', actif: true });
    expect((await m.envoyer('POST', '/api/profils', { nom: 'profil un' })).statusCode).toBe(409);
    expect(
      (await m.envoyer('PATCH', `/api/profils/${p.id}`, { actif: false })).json(),
    ).toMatchObject({ actif: false });
    expect(noms(await m.get('/api/profils'))).toEqual(['Profil Un']);
    expect(
      (await m.envoyer('PATCH', '/api/profils/00000000-0000-0000-0000-000000000000', {}))
        .statusCode,
    ).toBe(404);
  });

  it('règle priorité, étiquette, apporteur et gestionnaire, et efface par null', async () => {
    const m = await monterCrm();
    const p = await profil(m);
    const r = await m.envoyer('PUT', `/api/suivis/affaire/${m.extension}`, {
      priorite: 'haute',
      etapeRadar: 'repondu',
      apporteurId: p.id,
      gestionnaireId: p.id,
    });
    expect(r.json()).toMatchObject({
      priorite: 'haute',
      etapeRadar: 'repondu',
      apporteur: { id: p.id },
      gestionnaire: { id: p.id },
      apporteurHerite: false,
    });
    const efface = await m.envoyer('PUT', `/api/suivis/affaire/${m.extension}`, { priorite: null });
    expect(efface.json()).toMatchObject({ priorite: null, etapeRadar: 'repondu' });
    expect((await m.get(`/api/opportunites/${m.extension}`)).suivi.apporteur.nom).toBe('Profil Un');
  });

  it.each([
    ['type inconnu', '/api/suivis/rdv/00000000-0000-0000-0000-000000000000', {}, 400],
    ['fiche inconnue', '/api/suivis/contact/00000000-0000-0000-0000-000000000000', {}, 404],
    [
      'priorité inconnue',
      '/api/suivis/contact/00000000-0000-0000-0000-000000000000',
      { priorite: 'x' },
      400,
    ],
  ])('refuse %s', async (_, url, corps, statut) => {
    const m = await monterCrm();
    expect((await m.envoyer('PUT', url, corps)).statusCode).toBe(statut);
  });

  it('refuse un profil inconnu sans rien écrire', async () => {
    const m = await monterCrm();
    const r = await m.envoyer('PUT', `/api/suivis/contact/${m.alix}`, {
      apporteurId: '00000000-0000-0000-0000-000000000000',
    });
    expect(r.statusCode).toBe(400);
    expect(await m.db.select().from(s.suivis)).toEqual([]);
  });

  it('hérite l’apporteur du contact puis de l’entreprise, jamais le gestionnaire', async () => {
    const m = await monterCrm();
    const p = await profil(m);
    await m.envoyer('PUT', `/api/suivis/entreprise/${m.cave}`, {
      apporteurId: p.id,
      gestionnaireId: p.id,
    });
    const hérité = (await m.get(`/api/opportunites/${m.extension}`)).suivi;
    expect(hérité).toMatchObject({
      apporteur: { id: p.id },
      apporteurHerite: true,
      gestionnaire: null,
    });
    const q = await profil(m, 'Profil Deux');
    await m.envoyer('PUT', `/api/suivis/contact/${m.alix}`, { apporteurId: q.id });
    expect((await m.get(`/api/opportunites/${m.extension}`)).suivi.apporteur.id).toBe(q.id);
    await m.envoyer('PUT', `/api/suivis/affaire/${m.extension}`, { apporteurId: p.id });
    expect((await m.get(`/api/opportunites/${m.extension}`)).suivi).toMatchObject({
      apporteur: { id: p.id },
      apporteurHerite: false,
    });
  });

  it('montre « non attribué » et garde un profil désactivé', async () => {
    const m = await monterCrm();
    expect((await m.get(`/api/contacts/${m.alix}`)).suivi).toMatchObject({
      etapeRadar: null,
      priorite: null,
      apporteur: null,
      gestionnaire: null,
    });
    const p = await profil(m);
    await m.envoyer('PUT', `/api/suivis/contact/${m.alix}`, { apporteurId: p.id });
    await m.envoyer('PATCH', `/api/profils/${p.id}`, { actif: false });
    expect((await m.get(`/api/contacts/${m.alix}`)).suivi.apporteur).toMatchObject({
      nom: 'Profil Un',
      actif: false,
    });
  });

  it('place au Radar tant qu’aucun rendez-vous n’est lié, et le retire au premier', async () => {
    const m = await monterCrm();
    expect((await m.get(`/api/opportunites/${m.orpheline}`)).suivi.auRadar).toBe(true);
    const lignes = await m.get('/api/opportunites');
    expect(lignes.find((o: { id: string }) => o.id === m.orpheline).auRadar).toBe(true);
    // « Extension » has a meeting tied to it: it is in the pipeline.
    expect(lignes.find((o: { id: string }) => o.id === m.extension).auRadar).toBe(false);
    const [rdv] = await m.db
      .insert(s.rendezVous)
      .values({ eventId: 'evr', titre: 'Premier', debut: maintenant, fin: maintenant })
      .returning();
    await m.db.insert(s.rdvAffaires).values({ rendezVousId: rdv!.id, opportuniteId: m.orpheline });
    expect((await m.get(`/api/opportunites/${m.orpheline}`)).suivi.auRadar).toBe(false);
    // A cancelled meeting does not count.
    await m.db.update(s.rendezVous).set({ statut: 'annule' }).where(eq(s.rendezVous.id, rdv!.id));
    expect((await m.get(`/api/opportunites/${m.orpheline}`)).suivi.auRadar).toBe(true);
  });

  it('place une entreprise sans rendez-vous ni vente gagnée au Radar', async () => {
    const m = await monterCrm();
    const liste = await m.get('/api/entreprises');
    const par = (nom: string) => liste.find((e: { nom: string }) => e.nom === nom);
    // « Cave » has a meeting through its opportunity; « Labo » has won a deal.
    expect(par('Cave Fictive').auRadar).toBe(false);
    expect(par('Labo Fictif').auRadar).toBe(false);
    expect(
      (await m.get('/api/contacts')).find((c: { id: string }) => c.id === m.seul).auRadar,
    ).toBe(true);
  });

  describe('passages d’étape', () => {
    const preparer = async (reel: boolean) => {
      const m = await monterCrm({ reel });
      await m.db
        .update(s.opportunites)
        .set({ source: 'hubspot', sourceId: '20' })
        .where(eq(s.opportunites.id, m.extension));
      m.faux.objets('deals').push({ id: '20', properties: { dealstage: 'rdv' } });
      const p = await profil(m);
      return { m, p };
    };
    const passer = (m: Awaited<ReturnType<typeof monterCrm>>, corps: object) =>
      m.envoyer('POST', `/api/affaires/${m.extension}/etape`, { etape: 'offre', ...corps });

    it('enregistre l’auteur quand l’écriture est réelle', async () => {
      const { m, p } = await preparer(true);
      await m.envoyer('PUT', '/api/reglages/ecritures', { actif: true });
      expect((await passer(m, { auteurId: p.id })).json()).toMatchObject({ simulation: false });
      expect(await m.db.select().from(s.passages)).toMatchObject([
        { opportuniteId: m.extension, etape: 'offre', auteurId: p.id },
      ]);
    });

    it('n’enregistre rien en simulation', async () => {
      const { m, p } = await preparer(false);
      expect((await passer(m, { auteurId: p.id })).json()).toEqual({ simulation: true });
      expect(await m.db.select().from(s.passages)).toEqual([]);
    });

    it('n’enregistre rien quand HubSpot refuse', async () => {
      const { m, p } = await preparer(true);
      await m.envoyer('PUT', '/api/reglages/ecritures', { actif: true });
      m.faux.echouer('/crm/v3/objects/deals', 400);
      expect((await passer(m, { auteurId: p.id })).statusCode).toBe(502);
      expect(await m.db.select().from(s.passages)).toEqual([]);
    });

    it('refuse un auteur inconnu avant tout appel', async () => {
      const { m } = await preparer(true);
      await m.envoyer('PUT', '/api/reglages/ecritures', { actif: true });
      const r = await passer(m, { auteurId: '00000000-0000-0000-0000-000000000000' });
      expect(r.statusCode).toBe(400);
      expect(m.faux.appels.filter((a) => a.method === 'PATCH')).toEqual([]);
    });

    it('enregistre un passage sans auteur', async () => {
      const { m } = await preparer(true);
      await m.envoyer('PUT', '/api/reglages/ecritures', { actif: true });
      await passer(m, {});
      expect(await m.db.select().from(s.passages)).toMatchObject([{ auteurId: null }]);
    });
  });
});

describe('Radar : une affaire avancée reste au pipeline', () => {
  it('ne met pas au Radar une opportunité au-delà de la première étape, même sans rendez-vous', async () => {
    const m = await monterCrm();
    await m.db.insert(s.opportunites).values({ titre: 'Avancée', etape: 'offre', montant: 700 });
    const a = await m.get('/api/crm/accueil');
    expect(a.radar.fiches.map((f: { nom: string }) => f.nom)).not.toContain('Avancée');
    // « Extension » (500) and « Avancée » (700), both in the pipeline.
    expect(a.indicateurs).toMatchObject({ ouvertes: 2, montant: 1200 });
    const ligne = (await m.get('/api/opportunites')).find(
      (o: { titre: string }) => o.titre === 'Avancée',
    );
    expect(ligne.auRadar).toBe(false);
  });

  it('garde au Radar une opportunité à la première étape, ou d’étape inconnue', async () => {
    const m = await monterCrm();
    const a = await m.get('/api/crm/accueil');
    const noms = a.radar.fiches.map((f: { nom: string }) => f.nom);
    expect(noms).toContain('Station');
    expect(noms).toContain('Orpheline');
  });
});

describe('Radar : cas limites', () => {
  const noms = async (m: Awaited<ReturnType<typeof monterCrm>>) =>
    (await m.get('/api/crm/accueil')).radar.fiches.map(
      (f: { type: string; nom: string }) => `${f.type}:${f.nom}`,
    );
  const entreprise = async (m: Awaited<ReturnType<typeof monterCrm>>, nom: string) =>
    (await m.db.insert(s.entreprises).values({ nom }).returning())[0]!;
  const contact = async (
    m: Awaited<ReturnType<typeof monterCrm>>,
    nom: string,
    entrepriseId: string,
  ) => (await m.db.insert(s.contacts).values({ nom, entrepriseId }).returning())[0]!;

  it('ne compte pas à part le contact d’une entreprise déjà au Radar par son opportunité', async () => {
    const m = await monterCrm();
    const e = await entreprise(m, 'Entreprise Radar');
    await contact(m, 'Contact Radar', e.id);
    await m.db
      .insert(s.opportunites)
      .values({ titre: 'Piste Radar', etape: 'rdv', entrepriseId: e.id });
    const radar = await noms(m);
    expect(radar).toContain('affaire:Piste Radar');
    expect(radar).not.toContain('contact:Contact Radar');
    expect(radar).not.toContain('entreprise:Entreprise Radar');
  });

  it('laisse au Radar une entreprise dont la seule opportunité est perdue', async () => {
    const m = await monterCrm();
    const e = await entreprise(m, 'Entreprise Perdue');
    await m.db
      .insert(s.opportunites)
      .values({ titre: 'Piste perdue', etape: 'rdv', clos: 'perdu', entrepriseId: e.id });
    expect(await noms(m)).toContain('entreprise:Entreprise Perdue');
  });

  it('ne met pas au Radar un collègue d’une entreprise déjà rencontrée', async () => {
    const m = await monterCrm();
    const e = await entreprise(m, 'Entreprise Vue');
    const c1 = await contact(m, 'Collègue Un', e.id);
    await contact(m, 'Collègue Deux', e.id);
    const [rdv] = await m.db
      .insert(s.rendezVous)
      .values({ eventId: 'evc', titre: 'Vu', debut: maintenant, fin: maintenant })
      .returning();
    await m.db.insert(s.rdvContacts).values({ rendezVousId: rdv!.id, contactId: c1.id });
    await m.db.insert(s.rdvEntreprises).values({ rendezVousId: rdv!.id, entrepriseId: e.id });
    const radar = await noms(m);
    expect(radar).not.toContain('contact:Collègue Deux');
    expect(radar).not.toContain('contact:Collègue Un');
  });

  it('ne met pas au Radar le contact d’une entreprise qui a déjà acheté', async () => {
    const m = await monterCrm();
    const e = await entreprise(m, 'Entreprise Cliente');
    await contact(m, 'Contact Cliente', e.id);
    await m.db
      .insert(s.opportunites)
      .values({ titre: 'Vente faite', etape: 'signe', clos: 'gagne', entrepriseId: e.id });
    expect(await noms(m)).not.toContain('contact:Contact Cliente');
  });
});

describe('Radar, ventes comptées et contributions', () => {
  const profil = async (m: Awaited<ReturnType<typeof monterCrm>>, nom: string) =>
    (await m.envoyer('POST', '/api/profils', { nom })).json() as { id: string };

  it('compte les fiches au Radar sans doublon, par sous-étape', async () => {
    const m = await monterCrm();
    // Station, Orpheline (opportunities) and the person without company: « Lou » belongs to a
    // company that was met.
    let a = await m.get('/api/crm/accueil');
    expect(a.radar.total).toBe(3);
    expect(
      a.radar.fiches.map((f: { type: string; nom: string }) => `${f.type}:${f.nom}`).sort(),
    ).toEqual(['affaire:Orpheline', 'affaire:Station', 'contact:lou@example.com']);
    expect(a.radar.sousEtapes).toEqual([
      { id: 'a_enrichir', label: 'À enrichir', nombre: 3 },
      { id: 'pret', label: 'Prêts à contacter', nombre: 0 },
      { id: 'contacte', label: 'Contactés', nombre: 0 },
      { id: 'repondu', label: 'Ont répondu', nombre: 0 },
    ]);
    await m.envoyer('PUT', `/api/suivis/affaire/${m.affaire}`, { etapeRadar: 'repondu' });
    a = await m.get('/api/crm/accueil');
    expect(a.radar.sousEtapes.map((e: { nombre: number }) => e.nombre)).toEqual([2, 0, 0, 1]);
    // A meeting tied to « Station » takes it out of the Radar.
    const [rdv] = await m.db
      .insert(s.rendezVous)
      .values({ eventId: 'evs', titre: 'Premier', debut: maintenant, fin: maintenant })
      .returning();
    await m.db.insert(s.rdvAffaires).values({ rendezVousId: rdv!.id, opportuniteId: m.affaire });
    a = await m.get('/api/crm/accueil');
    expect(a.radar.total).toBe(2);
    expect(a.indicateurs.ouvertes).toBe(2);
  });

  it('compte une vente apportée seule, gérée seule ou les deux, une fois', async () => {
    const m = await monterCrm();
    const p = await profil(m, 'Profil Un');
    const q = await profil(m, 'Profil Deux');
    const gagnee = async (titre: string) =>
      (
        await m.db
          .insert(s.opportunites)
          .values({ titre, etape: 'signe', clos: 'gagne' })
          .returning()
      )[0]!.id;
    const [a1, a2, a3, a4] = [
      await gagnee('Apportée'),
      await gagnee('Gérée'),
      await gagnee('Les deux'),
      await gagnee('Autre'),
    ];
    const poser = (id: string, c: object) => m.envoyer('PUT', `/api/suivis/affaire/${id}`, c);
    await poser(a1!, { apporteurId: p.id });
    await poser(a2!, { gestionnaireId: p.id });
    await poser(a3!, { apporteurId: p.id, gestionnaireId: p.id });
    await poser(a4!, { apporteurId: q.id, gestionnaireId: q.id });
    const lire = (query: string) => m.get(`/api/crm/accueil${query}`);
    // « Ancienne » (won, no attribution) is never counted.
    expect((await lire(`?profil=${p.id}`)).indicateurs.ventesComptees).toEqual({
      comptees: 3,
      objectif: null,
    });
    expect((await lire(`?profil=${q.id}`)).indicateurs.ventesComptees.comptees).toBe(1);
    expect((await lire('')).indicateurs.ventesComptees).toBeNull();
    expect((await m.app.inject({ url: '/api/crm/accueil?profil=abc', headers })).statusCode).toBe(
      400,
    );
  });

  it('donne l’objectif de la configuration', async () => {
    const m = await monterCrm({ objectif: 10 });
    const p = await profil(m, 'Profil Un');
    expect((await m.get(`/api/crm/accueil?profil=${p.id}`)).indicateurs.ventesComptees).toEqual({
      comptees: 0,
      objectif: 10,
    });
  });

  it('totalise par profil actif, y compris à zéro', async () => {
    const m = await monterCrm();
    const p = await profil(m, 'Profil Un');
    await profil(m, 'Profil Deux');
    await m.envoyer('PUT', `/api/suivis/contact/${m.alix}`, { apporteurId: p.id });
    await m.envoyer('PUT', `/api/suivis/affaire/${m.extension}`, { gestionnaireId: p.id });
    await m.db
      .insert(s.passages)
      .values({ opportuniteId: m.extension, etape: 'offre', auteurId: p.id });
    const c = await m.get('/api/contributions');
    expect(c.map((x: { profil: { nom: string } }) => x.profil.nom)).toEqual([
      'Profil Deux',
      'Profil Un',
    ]);
    expect(c[0]).toMatchObject({ apportees: 0, gerees: 0, ventes: 0, passages: 0 });
    expect(c[1]).toMatchObject({ apportees: 1, gerees: 1, ventes: 0, passages: 1 });
  });
});
