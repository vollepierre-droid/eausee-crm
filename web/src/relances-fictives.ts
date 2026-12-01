import type { ActionPreparee, Relances } from '../../src/crm/relances.js';
import type { Source } from '../../src/relances/reglage.js';

// Invented queue lines, shared by the screen tests.
export function action(
  n: number,
  source: Source = 'jour',
  o: Partial<ActionPreparee> = {},
): ActionPreparee {
  const nom = `Organisation ${n}`;
  const suite = (libelle: string, type: 'appel' | 'email' | null) => ({
    libelle,
    type,
    jours: type ? 1 : 0,
    titre: type ? libelle : '',
  });
  return {
    cle: `entreprise:${n}`,
    entrepriseId: String(n),
    contactId: `c${n}`,
    opportuniteId: null,
    organisation: nom,
    contact: { nom: `Contact ${n}`, email: `c${n}@example.com`, telephone: '06 39 98 00 01' },
    canal: 'email',
    source,
    raisons: [
      { source, empreinte: `tache:t${n}`, tacheId: `t${n}`, jours: 0, texte: `Rappeler ${n}` },
    ],
    taches: [`t${n}`],
    dernierEchange: '2026-11-02',
    mail: { objet: `Objet ${n}`, corps: `Corps ${n}` },
    appel: { objectif: `Objectif ${n}`, ouverture: `Ouverture ${n}`, questions: ['Question ?'] },
    suites: {
      email: [suite('Relancer plus tard', 'email'), suite('Aucune suite', null)],
      joint: [suite('Compte rendu demain', 'email'), suite('Aucune suite', null)],
      sansReponse: [suite('Rappeler demain', 'appel'), suite('Écrire demain', 'email')],
    },
    ...o,
  };
}

export const file = (actions: ActionPreparee[], o: Partial<Relances> = {}): Relances => ({
  actions,
  reportsJours: [1, 3, 7],
  dernierLot: null,
  ...o,
});
