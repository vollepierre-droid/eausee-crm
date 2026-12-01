import type { ReactNode } from 'react';
import type { Activites } from '../../../../src/crm/activites.js';
import type { Position } from '../../../../src/crm/cycle.js';
import { useDonnees } from '../../api.js';
import { adresse, type Vue } from '../../route.js';

export type Colonne<L> = { titre: string; cellule(l: L): ReactNode };

export const libellePosition = (p: Position, horsPipeline = false) =>
  horsPipeline
    ? 'Hors du pipeline'
    : p.genre === 'etape'
      ? p.label
      : p.genre === 'gagnee'
        ? 'Gagnée'
        : p.genre === 'perdue'
          ? 'Perdue'
          : '—';

export function Table<L extends { id: string }>({
  colonnes,
  lignes,
  ouvrir,
}: {
  colonnes: Colonne<L>[];
  lignes: L[];
  ouvrir(l: L): void;
}) {
  return (
    <div className="carte tableau">
      <table>
        <thead>
          <tr>
            {colonnes.map((c) => (
              <th key={c.titre}>{c.titre}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lignes.map((l) => (
            <tr
              key={l.id}
              className="ouvrable"
              tabIndex={0}
              onClick={() => ouvrir(l)}
              onKeyDown={(e) => e.key === 'Enter' && ouvrir(l)}
            >
              {colonnes.map((c) => (
                <td key={c.titre}>{c.cellule(l)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const LISTES = [
  ['entreprises', 'Entreprises'],
  ['contacts', 'Contacts'],
  ['opportunites', 'Opportunités'],
  ['activites', 'Activités'],
] as const satisfies [Vue, string][];

// The four linked kinds of records, with how many there are of each.
export function Selecteur({ courante }: { courante: Vue }) {
  const entreprises = useDonnees<unknown[]>('/api/entreprises').donnees;
  const contacts = useDonnees<unknown[]>('/api/contacts').donnees;
  const opportunites = useDonnees<unknown[]>('/api/opportunites').donnees;
  const activites = useDonnees<Activites>('/api/activites').donnees;
  const nombres = {
    entreprises: entreprises?.length,
    contacts: contacts?.length,
    opportunites: opportunites?.length,
    activites:
      activites && activites.enRetard.length + activites.duJour.length + activites.aVenir.length,
  };
  return (
    <nav aria-label="Objets liés" className="objets">
      {LISTES.map(([vue, nom]) => (
        <a key={vue} href={adresse(vue)} aria-current={vue === courante ? 'page' : undefined}>
          {nom}
          <span className="nombre">{nombres[vue]}</span>
        </a>
      ))}
    </nav>
  );
}
