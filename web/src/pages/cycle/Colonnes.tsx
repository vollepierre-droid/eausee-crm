import { useState, type DragEvent } from 'react';
import type { Accueil } from '../../../../src/crm/accueil.js';
import type { LigneOpportunite } from '../../../../src/crm/fiches.js';
import { adresse, VUE_DE } from '../../route.js';
import { Priorite } from '../radar/Priorite.js';
import { Carte } from './Carte.js';

type FicheRadar = Accueil['radar']['fiches'][number];
const TYPES = { entreprise: 'Entreprise', contact: 'Contact', affaire: 'Opportunité' } as const;

export type Colonne = {
  id: string;
  nom: string;
  // The stage a drop writes; none for « Autres » and the closed columns.
  etape: string | null;
  affaires: LigneOpportunite[];
  // Before the first meeting: the records here move from one sub-stage to the next.
  radar?: FicheRadar[];
};
export type Issue = { nom: string; etape: string };

export function Colonnes({
  colonnes,
  issues,
  choisie,
  deplacer,
  etiqueter,
}: {
  colonnes: Colonne[];
  issues: Issue[];
  choisie: string | null;
  deplacer(a: LigneOpportunite, etape: string): void;
  etiqueter(f: FicheRadar, etape: string): void;
}) {
  const [glissee, setGlissee] = useState<LigneOpportunite | null>(null);
  const [glisseeRadar, setGlisseeRadar] = useState<FicheRadar | null>(null);
  const fin = () => {
    setGlissee(null);
    setGlisseeRadar(null);
  };
  const prendre = (a: LigneOpportunite) => (e: DragEvent) => {
    e.dataTransfer.setData('text/plain', a.id);
    setGlissee(a);
  };
  const prendreRadar = (f: FicheRadar) => (e: DragEvent) => {
    e.dataTransfer.setData('text/plain', f.id);
    setGlisseeRadar(f);
  };
  const cible = (c: { etape: string | null; radar?: unknown; id: string }) => ({
    onDragOver: (e: DragEvent) => (c.etape || c.radar) && e.preventDefault(),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      // A record at the Radar only moves between sub-stages, a deal only between stages.
      if (glissee && c.etape && c.etape !== glissee.etape) deplacer(glissee, c.etape);
      if (glisseeRadar && c.radar && c.id !== glisseeRadar.etape) etiqueter(glisseeRadar, c.id);
      fin();
    },
  });
  return (
    <>
      {glissee && issues.length > 0 && (
        <div className="issues">
          {issues.map((i) => (
            <div key={i.etape} className="issue" {...cible({ id: i.etape, etape: i.etape })}>
              Déposer ici : {i.nom}
            </div>
          ))}
        </div>
      )}
      <div className="colonnes">
        {colonnes.map((c) => (
          <section
            key={c.id}
            className={c.radar ? 'colonne radar' : 'colonne'}
            aria-label={c.nom}
            aria-current={choisie === c.id ? 'true' : undefined}
            {...cible(c)}
          >
            <h2>
              {c.nom} <span className="sous">{c.radar ? c.radar.length : c.affaires.length}</span>
            </h2>
            {c.radar?.map((f) => (
              <article
                key={`${f.type}-${f.id}`}
                className="carte-radar"
                draggable
                onDragStart={prendreRadar(f)}
                onDragEnd={fin}
              >
                <span className="sous">{TYPES[f.type]}</span>
                <strong>
                  <a href={adresse(VUE_DE[f.type], f.id)} draggable={false}>
                    {f.nom}
                  </a>
                </strong>
                <Priorite valeur={f.priorite} />
              </article>
            ))}
            {c.affaires.map((a) => (
              <Carte
                key={a.id}
                a={a}
                glisser={a.clos === null ? prendre(a) : undefined}
                lacher={fin}
              />
            ))}
          </section>
        ))}
      </div>
    </>
  );
}
