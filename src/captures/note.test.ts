import { describe, expect, it } from 'vitest';
import { texteNote, type Formulaire } from './note.js';

const vide: Formulaire = {
  note: true,
  resume: '',
  participants: [],
  pointsCles: [],
  decisions: [],
  engagements: [],
  suite: null,
};

describe('note HubSpot', () => {
  it('omet les rubriques vides', () => {
    expect(texteNote({ ...vide, resume: 'Point fait.' }, { titre: 'Point technique' })).toBe(
      'Point technique\n\nPoint fait.',
    );
  });
  it('range toutes les rubriques et écrit les dates en français', () => {
    const f: Formulaire = {
      ...vide,
      participants: ['Alix', 'Sacha'],
      pointsCles: ['Protocole relu'],
      decisions: ['Nouveau point en mars'],
      engagements: [
        { cle: 'a', sens: 'nous', texte: 'Envoyer', echeance: '2026-12-04', tache: true },
        { cle: 'b', sens: 'eux', texte: 'Calendrier', echeance: null, tache: false },
      ],
      suite: { titre: 'Relancer', type: 'appel', jour: '2027-03-15' },
    };
    expect(texteNote(f, { titre: 'Compte rendu' })).toBe(
      [
        'Compte rendu',
        'Participants : Alix, Sacha',
        'Points clés :\n- Protocole relu',
        'Décisions :\n- Nouveau point en mars',
        'Nos engagements :\n- Envoyer (avant le 4 décembre 2026)',
        'Leurs engagements :\n- Calendrier',
        'Suite : Relancer (15 mars 2027)',
      ].join('\n\n'),
    );
  });
});
