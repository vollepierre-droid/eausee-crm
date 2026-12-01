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
    expect(a.indicateurs).toEqual({
      ouvertes: 3,
      montant: 1500,
      pondere: 250,
      rdvSept: 1,
      prochainRdv: '2026-12-03T09:00:00.000Z',
      retards: 1,
    });
    expect(titres(a.prochains)).toEqual(['Visite', 'Plus tard']);
    expect(a.prochains[0].organisation).toBe('Cave Fictive');
  });

  it('suit les étapes ouvertes dans l’ordre, puis « Autres »', async () => {
    const m = await monterSemaine();
    const a = await m.get('/api/crm/accueil');
    expect(a.frise).toEqual([
      { id: 'rdv', label: 'Rendez-vous', nombre: 1, montant: 1000 },
      { id: 'offre', label: 'Offre', nombre: 1, montant: 500 },
      { id: 'autres', label: 'Autres', nombre: 1, montant: 0 },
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
