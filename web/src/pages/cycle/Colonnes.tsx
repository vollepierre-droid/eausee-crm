import { useState, type DragEvent } from 'react';
import type { LigneOpportunite } from '../../../../src/crm/fiches.js';
import { Carte } from './Carte.js';

export type Colonne = {
  id: string;
  nom: string;
  // The stage a drop writes; none for « Autres » and the closed columns.
  etape: string | null;
  affaires: LigneOpportunite[];
};
export type Issue = { nom: string; etape: string };

export function Colonnes({
  colonnes,
  issues,
  choisie,
  deplacer,
}: {
  colonnes: Colonne[];
  issues: Issue[];
  choisie: string | null;
  deplacer(a: LigneOpportunite, etape: string): void;
}) {
  const [glissee, setGlissee] = useState<LigneOpportunite | null>(null);
  const prendre = (a: LigneOpportunite) => (e: DragEvent) => {
    e.dataTransfer.setData('text/plain', a.id);
    setGlissee(a);
  };
  const cible = (etape: string | null) => ({
    onDragOver: (e: DragEvent) => etape && e.preventDefault(),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      if (glissee && etape && etape !== glissee.etape) deplacer(glissee, etape);
      setGlissee(null);
    },
  });
  return (
    <>
      {glissee && issues.length > 0 && (
        <div className="issues">
          {issues.map((i) => (
            <div key={i.etape} className="issue" {...cible(i.etape)}>
              Déposer ici : {i.nom}
            </div>
          ))}
        </div>
      )}
      <div className="colonnes">
        {colonnes.map((c) => (
          <section
            key={c.id}
            className="colonne"
            aria-label={c.nom}
            aria-current={choisie === c.id ? 'true' : undefined}
            {...cible(c.etape)}
          >
            <h2>
              {c.nom} <span className="sous">{c.affaires.length}</span>
            </h2>
            {c.affaires.map((a) => (
              <Carte
                key={a.id}
                a={a}
                glisser={a.clos === null ? prendre(a) : undefined}
                lacher={() => setGlissee(null)}
              />
            ))}
          </section>
        ))}
      </div>
    </>
  );
}
