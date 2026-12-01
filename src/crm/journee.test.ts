import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { fauxGoogle } from '../../test/faux-google.js';
import { createTestDb } from '../../test/postgres.js';
import { createGoogleClient } from '../connecteurs/google/client.js';
import * as s from '../db/schema.js';
import { lireReglage } from '../planification/reglage.js';
import { semaine } from './agenda.js';
import { journee } from './journee.js';
import { publierBlocs } from './publication.js';
import { reglerEcritures } from './verrou.js';
import { loadConfig } from '../config.js';

const reglage = lireReglage(JSON.parse(readFileSync('config/planning.exemple.json', 'utf8')));
const bases: { close(): Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(bases.splice(0).map((b) => b.close()));
});
// 1er décembre 2026 : Paris = UTC+1.
const a = (hhmm: string, jour = '2026-12-01') => new Date(`${jour}T${hhmm}:00+01:00`);

async function monter() {
  const base = await createTestDb();
  bases.push(base);
  const { db } = base;
  const [e] = await db
    .insert(s.entreprises)
    .values({ nom: 'Cave Fictive', domaineRelation: 'Commercial', rythmeContactJours: 10 })
    .returning();
  const [c] = await db
    .insert(s.contacts)
    .values({ nom: 'Lou Maquette', telephone: '06 39 98 00 01', entrepriseId: e!.id })
    .returning();
  await db.insert(s.activites).values([
    {
      type: 'note',
      entrepriseId: e!.id,
      at: a('09:00', '2026-11-02'),
      resume: 'Dernier échange fictif',
    },
    { type: 'reunion', entrepriseId: e!.id, at: a('09:00', '2026-12-20'), resume: 'À venir' },
  ]);
  const tache = async (titre: string, echeance: Date | null, o: Record<string, unknown> = {}) =>
    (
      await db
        .insert(s.taches)
        .values({ titre, echeance, canal: 'appel', entrepriseId: e!.id, contactId: c!.id, ...o })
        .returning()
    )[0]!;
  const retard = await tache('Rappeler', a('09:00', '2026-11-27'));
  await tache('Écrire', a('15:00'), { canal: 'email' });
  await tache('Demain', a('09:00', '2026-12-02'));
  await tache('Faite', a('09:00'), { faitAt: a('09:45') });
  await tache('Sans date', null);
  const rdv = async (
    eventId: string,
    titre: string,
    debut: Date,
    fin: Date,
    o: Record<string, unknown> = {},
  ) =>
    (
      await db
        .insert(s.rendezVous)
        .values({ eventId, titre, debut, fin, ...o })
        .returning()
    )[0]!;
  const point = await rdv('r1', 'Point technique', a('10:30'), a('11:30'));
  await db.insert(s.rdvContacts).values({ rendezVousId: point.id, contactId: c!.id });
  await rdv('r2', 'Annulé', a('14:00'), a('15:00'), { statut: 'annule' });
  await rdv('r3', 'Jeudi', a('10:00', '2026-12-03'), a('11:00', '2026-12-03'));
  const lire = (hhmm: string) => journee(db, { maintenant: a(hhmm), reglage });
  const blocs = (j: Awaited<ReturnType<typeof lire>>) =>
    j.elements.filter((x) => x.genre === 'bloc').map((x) => [x.titre, x.debut]);
  return { db, e: e!, retard, lire, blocs, rdv };
}

describe('journée', () => {
  it('assemble repères, blocs, relances et semaine', async () => {
    const m = await monter();
    const j = await m.lire('08:30');
    expect(j).toMatchObject({
      jour: '2026-12-01',
      mode: 'avant',
      reperes: { rdv: 1, taches: 2, retard: 1 },
    });
    expect(m.blocs(j)).toEqual([
      ['Rappeler', a('09:30').toISOString()],
      ['Écrire', a('09:50').toISOString()],
    ]);
    expect(j.prochain).toEqual({ titre: 'Point technique', debut: a('10:30').toISOString() });
    expect(j.suivants).toHaveLength(4);
    expect(j.suivants[0]).toMatchObject({ genre: 'plage', titre: 'Travail de fond' });
    expect(j.relances.map((t) => t.titre)).toEqual(['Rappeler', 'Écrire']);
    expect(j.relances[0]).toMatchObject({
      domaine: 'Commercial',
      organisation: { nom: 'Cave Fictive' },
      contact: { nom: 'Lou Maquette', telephone: '06 39 98 00 01' },
      contexte: { date: '2026-11-02', texte: 'Dernier échange fictif' },
    });
    expect(j.faites.map((t) => t.titre)).toEqual(['Faite']);
    expect(j.aVenir.map((x) => x.jour)).toEqual(['2026-12-02', '2026-12-03']);
    expect(j.refroidissent).toMatchObject([{ nom: 'Cave Fictive', rythme: 10 }]);
  });

  it('ne place rien en plage protégée', async () => {
    const m = await monter();
    const j = await m.lire('08:30');
    for (const [, debut] of m.blocs(j)) expect(new Date(debut as string) >= a('09:30')).toBe(true);
  });

  it('garde le bloc commencé quand le plan change', async () => {
    const m = await monter();
    await m.lire('09:29');
    await m.rdv('r4', 'Ajouté', a('09:40'), a('10:10'));
    const j = await m.lire('09:35');
    expect(m.blocs(j)[0]).toEqual(['Rappeler', a('09:30').toISOString()]);
    expect(j).toMatchObject({
      mode: 'bloc',
      courant: { genre: 'bloc', titre: 'Rappeler', tache: { titre: 'Rappeler' } },
    });
    expect(m.blocs(j)[1]![1]).toBe(a('10:15').toISOString());
  });

  it('libère le bloc d’une tâche faite', async () => {
    const m = await monter();
    await m.lire('09:35');
    await m.db.update(s.taches).set({ faitAt: a('09:36') });
    const j = await m.lire('09:37');
    expect(m.blocs(j)).toEqual([]);
    expect(await m.db.select().from(s.blocsPlan)).toEqual([]);
  });

  it('décrit le rendez-vous en cours avec ses personnes', async () => {
    const m = await monter();
    const j = await m.lire('10:45');
    expect(j).toMatchObject({
      mode: 'rdv',
      courant: {
        genre: 'rdv',
        titre: 'Point technique',
        personnes: ['Lou Maquette'],
        contexte: { texte: 'Dernier échange fictif' },
      },
    });
  });

  it('désigne l’organisation du rendez-vous terminé', async () => {
    const m = await monter();
    const point = (await m.db.select().from(s.rendezVous)).find((r) => r.eventId === 'r1')!;
    await m.db.insert(s.rdvEntreprises).values({ rendezVousId: point.id, entrepriseId: m.e.id });
    expect(await m.lire('11:32')).toMatchObject({
      mode: 'fin',
      courant: { genre: 'rdv', organisation: { id: m.e.id, nom: 'Cave Fictive' } },
    });
  });

  it('liste les opportunités ouvertes sans activité prévue', async () => {
    const m = await monter();
    const [seule] = await m.db
      .insert(s.opportunites)
      .values({ titre: 'Seule', etape: 'rdv', entrepriseId: m.e.id })
      .returning();
    const [suivie] = await m.db
      .insert(s.opportunites)
      .values({ titre: 'Suivie', etape: 'rdv' })
      .returning();
    await m.db.insert(s.taches).values({ titre: 'Chiffrer', opportuniteId: suivie!.id });
    await m.db.insert(s.opportunites).values([
      { titre: 'Gagnée', etape: 'ok', clos: 'gagne' },
      { titre: 'Dehors', etape: 'rdv', horsPipeline: true },
    ]);
    const j = await m.lire('09:00');
    expect(j.sansActivite).toEqual([
      { id: seule!.id, titre: 'Seule', organisation: 'Cave Fictive' },
    ]);
  });

  it('liste les rendez-vous terminés, liés, sans compte rendu', async () => {
    const m = await monter();
    const lie = async (eventId: string, titre: string, debut: Date, fin: Date, o = {}) => {
      const r = await m.rdv(eventId, titre, debut, fin, o);
      await m.db.insert(s.rdvEntreprises).values({ rendezVousId: r.id, entrepriseId: m.e.id });
      return r;
    };
    await lie('c1', 'Terminé', a('12:00'), a('12:30'));
    await lie('c2', 'Déjà rendu', a('12:00'), a('12:30'), { compteRendu: 'Fait' });
    await lie('c3', 'Pas fini', a('13:30'), a('14:30'));
    await lie('c4', 'Annulé aussi', a('12:00'), a('12:30'), { statut: 'annule' });
    await m.rdv('c5', 'Sans fiche', a('12:00'), a('12:30'));
    const j = await m.lire('13:00');
    // « Point technique » of the set-up, linked to a contact, ended at 11:30.
    expect(j.aCompteRendu.map((r) => r.titre)).toEqual(['Point technique', 'Terminé']);
  });

  it('calcule le plan même quand Google est en erreur', async () => {
    const m = await monter();
    await m.db.insert(s.etatsSources).values({ source: 'google', erreur: 'Reconnectez Google' });
    expect((await m.lire('08:30')).reperes.rdv).toBe(1);
  });
});

describe('semaine', () => {
  it('sépare les retards et ne les répète pas', async () => {
    const m = await monter();
    await m.lire('08:30');
    const r = await semaine(m.db, { du: '2026-11-30', au: '2026-12-06', maintenant: a('08:30') });
    expect(r.enRetard.map((t) => t.titre)).toEqual(['Rappeler']);
    expect(r.taches.map((t) => t.titre).sort()).toEqual(['Demain', 'Faite', 'Écrire']);
    expect(r.rdv.map((x) => x.titre)).toEqual(['Point technique', 'Jeudi']);
    expect(r.blocs).toHaveLength(2);
  });
});

describe('publication des blocs', () => {
  const monterGoogle = () => {
    const faux = fauxGoogle();
    const client = createGoogleClient({
      clientId: 'id',
      clientSecret: 'change-me',
      lireRafraichissement: async () => 'rafraichir-change-me',
      fetch: faux.fetch,
    });
    return { faux, client };
  };
  const config = loadConfig({ DATABASE_URL: 'x', REAL_WRITES: 'on' });

  it('écrit les blocs du jour, verrous ouverts seulement', async () => {
    const m = await monter();
    const g = monterGoogle();
    const publier = () => publierBlocs(m.db, g.client, { config, reglage, maintenant: a('08:30') });
    await publier();
    expect(g.faux.appels).toHaveLength(0);
    await reglerEcritures(m.db, true);
    await publier();
    expect(Object.keys(g.faux.agendas)).toHaveLength(2);
  });

  it('note un échec puis l’efface au succès', async () => {
    const m = await monter();
    const g = monterGoogle();
    await reglerEcritures(m.db, true);
    g.faux.echouer(() => true, 500, 1);
    await publierBlocs(m.db, g.client, { config, reglage, maintenant: a('08:30') });
    const erreur = async () =>
      (await m.db.select().from(s.reglages)).find((r) => r.cle === 'blocs_erreur')?.valeur;
    expect(await erreur()).toContain('500');
    await publierBlocs(m.db, g.client, { config, reglage, maintenant: a('08:31') });
    expect(await erreur()).toBeUndefined();
  });
});
