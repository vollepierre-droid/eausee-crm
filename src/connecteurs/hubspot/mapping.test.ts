import { describe, expect, it } from 'vitest';
import {
  mapActivite,
  mapAffaire,
  mapContact,
  mapEntreprise,
  mapEtapes,
  mapTache,
  nomDeRepli,
  PROPRIETES,
} from './mapping.js';

const o = (properties: Record<string, string | null>, id = '7') => ({ id, properties });
const etapes = [
  { id: 'rdv', label: 'Rendez-vous', ordre: 0, clos: false, gagne: false, probabilite: 20 },
];

describe('champs absents et vides', () => {
  it('laisse intact un champ absent', () => {
    const r = mapEntreprise(o({ name: 'Camping des Tests' }));
    expect(r).toMatchObject({ sourceId: '7', nom: 'Camping des Tests' });
    expect(r).not.toHaveProperty('ville');
    expect(r).not.toHaveProperty('rythmeContactJours');
  });
  it('vide un champ vide ou nul', () => {
    const r = mapEntreprise(o({ city: '', industry: null }));
    expect(r.ville).toBeNull();
    expect(r.secteur).toBeNull();
    expect(r).not.toHaveProperty('nom');
  });
});

describe('noms de repli', () => {
  it('nomme un contact sans nom par son adresse', () => {
    expect(nomDeRepli('contact', o({ email: 'x@example.com' }))).toBe('x@example.com');
    expect(mapContact(o({ firstname: '', lastname: null, email: 'x@example.com' })).nom).toBe(
      'x@example.com',
    );
  });
  it('nomme une société par son site, sinon par son numéro', () => {
    expect(nomDeRepli('entreprise', o({ domain: 'example.com' }))).toBe('example.com');
    expect(nomDeRepli('entreprise', o({}))).toBe('Sans nom (7)');
    expect(mapEntreprise(o({ name: '' })).nom).toBe('Sans nom (7)');
  });
  it('n’invente pas de nom quand la réponse n’en parle pas', () => {
    expect(mapContact(o({ phone: '06 39 98 00 01' }))).not.toHaveProperty('nom');
  });
});

describe('société et contact', () => {
  it('reprend les champs, dont ceux ajoutés', () => {
    expect(
      mapEntreprise(
        o({
          name: 'Cave Fictive',
          numberofemployees: '12',
          domain: 'example.com',
          description: 'Contexte fictif',
          createdate: '2026-09-01T08:00:00Z',
          eausee_domaine: 'Commercial',
          eausee_prochaine_action: 'Rappeler',
        }),
      ),
    ).toMatchObject({
      taille: 12,
      domaine: 'example.com',
      contexte: 'Contexte fictif',
      creeSourceLe: new Date('2026-09-01T08:00:00Z'),
      domaineRelation: 'Commercial',
      prochaineAction: 'Rappeler',
    });
  });
  it.each([
    ['45', 45],
    ['0', null],
    ['-3', null],
    ['1.5', null],
    ['abc', null],
  ])('rythme %s', (v, attendu) => {
    expect(mapEntreprise(o({ eausee_rythme_contact: v })).rythmeContactJours).toBe(attendu);
  });
  it('assemble le nom, la fonction, le rôle, la base légale et les adresses', () => {
    expect(
      mapContact(
        o({
          firstname: 'Lou',
          lastname: 'Maquette',
          jobtitle: 'Chai',
          hs_buying_role: 'DECISION_MAKER',
          hs_legal_basis: 'Base de test',
          email: 'lou@example.com',
          hs_additional_emails: 'a@example.com; lou@example.com;b@example.com',
        }),
      ),
    ).toMatchObject({
      nom: 'Lou Maquette',
      fonction: 'Chai',
      role: 'DECISION_MAKER',
      baseLegale: 'Base de test',
      adresses: ['lou@example.com', 'a@example.com', 'b@example.com'],
    });
  });
});

describe('affaire', () => {
  it.each([
    ['1000.6', 1001],
    ['abc', null],
    ['', null],
  ])('montant %s', (v, attendu) => {
    expect(mapAffaire(o({ amount: v }), etapes).montant).toBe(attendu);
  });
  it.each([
    [{ hs_is_closed: 'true', hs_is_closed_won: 'true' }, 'gagne'],
    [{ hs_is_closed: 'true', hs_is_closed_won: 'false' }, 'perdu'],
    [{ hs_is_closed: 'false', hs_is_closed_won: 'false' }, null],
  ])('clôture %j', (p, attendu) => {
    expect(mapAffaire(o(p), etapes).clos).toBe(attendu);
  });
  it('reprend étape, échéance et dates d’entrée', () => {
    expect(
      mapAffaire(
        o({
          dealname: 'Station',
          dealstage: 'rdv',
          closedate: '2027-02-01T00:00:00Z',
          hs_v2_date_entered_rdv: '2026-10-01T00:00:00Z',
        }),
        etapes,
      ),
    ).toMatchObject({
      titre: 'Station',
      etape: 'rdv',
      echeance: '2027-02-01',
      etapesDates: { rdv: '2026-10-01T00:00:00.000Z' },
    });
  });
});

describe('tâche, historique, étapes', () => {
  it.each([
    ['CALL', 'appel'],
    ['EMAIL', 'email'],
    ['TODO', 'tache'],
  ])('type %s', (t, attendu) => {
    expect(mapTache(o({ hs_task_type: t }))).toMatchObject({ type: attendu, canal: attendu });
  });
  it.each([
    ['HIGH', 'haute'],
    ['MEDIUM', 'moyenne'],
    ['LOW', 'basse'],
    ['NONE', null],
  ])('priorité %s', (p, attendu) => {
    expect(mapTache(o({ hs_task_priority: p })).priorite).toBe(attendu);
  });
  it('date l’achèvement seulement si terminée', () => {
    const date = '2026-11-02T09:00:00Z';
    expect(
      mapTache(o({ hs_task_status: 'COMPLETED', hs_task_completion_date: date })).faitAt,
    ).toEqual(new Date(date));
    expect(
      mapTache(o({ hs_task_status: 'NOT_STARTED', hs_task_completion_date: date })).faitAt,
    ).toBeNull();
  });
  it('lit le propriétaire d’une tâche, le vide, et ignore son absence', () => {
    expect(mapTache(o({ hubspot_owner_id: '42' })).proprietaire).toBe('42');
    expect(mapTache(o({ hubspot_owner_id: '' })).proprietaire).toBeNull();
    expect(mapTache(o({}))).not.toHaveProperty('proprietaire');
    expect(PROPRIETES.tasks).toContain('hubspot_owner_id');
  });
  it('retire les balises des notes', () => {
    const r = mapActivite(
      'notes',
      o({
        hs_note_body: '<p>Visite &amp; devis</p><p><b>Suite</b></p>',
        hs_timestamp: '2026-11-03T10:00:00Z',
      }),
    );
    expect(r).toMatchObject({ sourceId: 'notes:7', type: 'note', resume: 'Visite & devis\nSuite' });
  });
  it('ne lit jamais le corps d’un mail', () => {
    expect(PROPRIETES.emails).toEqual(['hs_email_subject', 'hs_timestamp']);
    const r = mapActivite(
      'emails',
      o({
        hs_email_subject: 'Objet',
        hs_email_text: 'secret',
        hs_timestamp: '2026-11-03T10:00:00Z',
      }),
    );
    expect(r).toMatchObject({ type: 'email', titre: 'Objet' });
    expect(r.resume ?? null).toBeNull();
  });
  it('convertit les étapes', () => {
    expect(
      mapEtapes({
        stages: [
          {
            id: 'b',
            label: 'Gagnée',
            displayOrder: 2,
            metadata: { isClosed: 'true', probability: '1.0' },
          },
          {
            id: 'a',
            label: 'Contact',
            displayOrder: 1,
            metadata: { isClosed: 'false', probability: '0.4' },
          },
        ],
      }),
    ).toEqual([
      { id: 'a', label: 'Contact', ordre: 1, clos: false, gagne: false, probabilite: 40 },
      { id: 'b', label: 'Gagnée', ordre: 2, clos: true, gagne: true, probabilite: 100 },
    ]);
  });
});
