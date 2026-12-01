import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../test/postgres.js';
import { lireProposition } from './captures/proposition.js';
import { aTraiter } from './crm/captures.js';
import { journee } from './crm/journee.js';
import { accueil } from './crm/accueil.js';
import { contributions } from './crm/contributions.js';
import { listeContacts, listeEntreprises, listeOpportunites } from './crm/fiches.js';
import { listeOrganisations } from './crm/lectures.js';
import { relances } from './crm/relances.js';
import * as s from './db/schema.js';
import { chargerDemo } from './demo.js';
import { lireReglage } from './planification/reglage.js';
import { chargerRelances } from './relances/reglage.js';

const reglage = lireReglage(JSON.parse(readFileSync('config/planning.exemple.json', 'utf8')));
const bases: { close(): Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(bases.splice(0).map((b) => b.close()));
});
const monter = async () => {
  const base = await createTestDb();
  bases.push(base);
  return base.db;
};

describe('démonstration', () => {
  it('donne une journée complète', async () => {
    const db = await monter();
    await chargerDemo(db, '2026-12-01');
    const maintenant = new Date('2026-12-01T07:30:00Z');
    const j = await journee(db, { maintenant, reglage });
    expect(j.reperes.rdv).toBeGreaterThan(1);
    expect(j.reperes.retard).toBeGreaterThan(0);
    expect(j.elements.filter((e) => e.genre === 'bloc').length).toBeGreaterThan(2);
    expect(j.relances.some((t) => t.contexte)).toBe(true);
    expect(j.aVenir.length).toBeGreaterThan(1);
    const orgs = await listeOrganisations(db, {}, maintenant);
    expect(orgs.length).toBeGreaterThan(8);
    expect(orgs.some((o) => o.refroidit)).toBe(true);
  });

  it('montre le cycle de vente avec des fiches liées de plusieurs façons', async () => {
    const db = await monter();
    await chargerDemo(db, '2026-12-01');
    const maintenant = new Date('2026-12-01T07:30:00Z');
    const entreprises = await listeEntreprises(db, undefined, maintenant);
    expect(entreprises.some((e) => e.contacts.length >= 2 && e.opportunites >= 2)).toBe(true);
    const opportunites = await listeOpportunites(db, undefined, maintenant);
    expect(opportunites.some((o) => o.clos === 'gagne')).toBe(true);
    expect(opportunites.some((o) => o.clos === 'perdu')).toBe(true);
    const contacts = await listeContacts(db, undefined, maintenant);
    expect(contacts.some((c) => c.entreprise === null && c.incomplet)).toBe(true);
    const etapes = await db.select().from(s.etapes);
    expect(etapes.filter((e) => !e.clos).every((e) => e.probabilite > 0)).toBe(true);
    expect(etapes.some((e) => e.clos && e.gagne)).toBe(true);
    expect(etapes.some((e) => e.clos && !e.gagne)).toBe(true);
    const liens = await db.select().from(s.rdvEntreprises);
    expect(liens.length).toBeGreaterThan(0);
  });

  it('met des fiches à chaque sous-étape du Radar, avec des priorités variées', async () => {
    const db = await monter();
    await chargerDemo(db, '2026-12-01');
    const maintenant = new Date('2026-12-01T07:30:00Z');
    const a = await accueil(db, maintenant, {});
    expect(a.radar.sousEtapes.every((e) => e.nombre > 0)).toBe(true);
    const priorites = new Set((await db.select().from(s.suivis)).map((x) => x.priorite));
    expect(priorites).toEqual(new Set(['haute', 'moyenne', 'basse', null]));
  });

  it('compte une vente apportée seule et une vente gérée seule', async () => {
    const db = await monter();
    await chargerDemo(db, '2026-12-01');
    const profils = await db.select().from(s.profils);
    expect(profils.length).toBeGreaterThanOrEqual(2);
    const maintenant = new Date('2026-12-01T07:30:00Z');
    const principal = (await contributions(db)).find((c) => c.ventes >= 2)!;
    expect(principal).toBeDefined();
    const a = await accueil(db, maintenant, { profil: principal.profil.id, objectif: 10 });
    expect(a.indicateurs.ventesComptees).toEqual({ comptees: principal.ventes, objectif: 10 });
    const suivis = await db.select().from(s.suivis);
    const seul = (cle: 'apporteurId' | 'gestionnaireId', autre: 'apporteurId' | 'gestionnaireId') =>
      suivis.some(
        (x) => x.cible === 'affaire' && x[cle] === principal.profil.id && x[autre] === null,
      );
    expect(seul('apporteurId', 'gestionnaireId')).toBe(true);
    expect(seul('gestionnaireId', 'apporteurId')).toBe(true);
    expect((await db.select().from(s.passages)).length).toBeGreaterThan(0);
  });

  it('sort une fiche du Radar quand un rendez-vous lui est lié', async () => {
    const db = await monter();
    await chargerDemo(db, '2026-12-01');
    const maintenant = new Date('2026-12-01T07:30:00Z');
    const avant = (await accueil(db, maintenant, {})).radar.total;
    const camping = (await db.select().from(s.entreprises)).find(
      (e) => e.nom === 'Camping des Tests',
    )!;
    const [rdv] = await db.select().from(s.rendezVous);
    await db.insert(s.rdvEntreprises).values({ rendezVousId: rdv!.id, entrepriseId: camping.id });
    expect((await accueil(db, maintenant, {})).radar.total).toBeLessThan(avant);
  });

  it('remplit la file avec les quatre origines', async () => {
    const db = await monter();
    await chargerDemo(db, '2026-12-01');
    const { actions } = await relances(db, {
      maintenant: new Date('2026-12-01T09:00:00Z'),
      regles: chargerRelances(null),
      proprietaire: null,
    });
    expect(new Set(actions.map((a) => a.source))).toEqual(
      new Set(['retard', 'jour', 'froide', 'affaire']),
    );
    expect(actions.every((a) => a.contact?.email && a.contact.telephone)).toBe(true);
  });

  it('laisse une capture avec sa proposition et des engagements des deux côtés', async () => {
    const db = await monter();
    await chargerDemo(db, '2026-12-01');
    const captures = await aTraiter(db);
    const prete = captures.find((c) => c.demande === 'prete')!;
    expect(prete.organisation).not.toBeNull();
    expect(lireProposition(prete.proposition).engagements.length).toBeGreaterThan(0);
    expect(captures.some((c) => c.demande === 'aucune')).toBe(true);
    const sens = (await db.select().from(s.engagements)).map((e) => e.sens);
    expect(new Set(sens)).toEqual(new Set(['nous', 'eux']));
  });

  it('n’emploie que des coordonnées fictives', async () => {
    const db = await monter();
    await chargerDemo(db, '2026-12-01');
    for (const c of await db.select().from(s.contacts)) {
      expect(c.email).toMatch(/@example\.com$/);
      expect(c.telephone).toMatch(/^06 39 98 /);
    }
  });

  it('refuse une base non vide', async () => {
    const db = await monter();
    await db.insert(s.entreprises).values({ nom: 'Déjà là' });
    await expect(chargerDemo(db, '2026-12-01')).rejects.toThrow('vide');
  });

  it('refuse une base déjà synchronisée', async () => {
    const db = await monter();
    await db.insert(s.etatsSources).values({ source: 'hubspot', dernierSucces: new Date() });
    await expect(chargerDemo(db, '2026-12-01')).rejects.toThrow('synchronisée');
  });
});
