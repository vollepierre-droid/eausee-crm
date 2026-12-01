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
