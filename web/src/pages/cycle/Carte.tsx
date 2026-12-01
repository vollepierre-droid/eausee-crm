import type { DragEvent } from 'react';
import type { LigneOpportunite } from '../../../../src/crm/fiches.js';
import { date, montant, ou } from '../../format.js';
import { adresse } from '../../route.js';
import { jourParis } from '../agenda/dates.js';
import { Priorite } from '../radar/Priorite.js';

function Suite({ a }: { a: LigneOpportunite }) {
  const { texte, date: jour } = a.prochaineAction;
  if (!texte && !jour) return <div className="action alerte">Aucune activité prévue</div>;
  const quand = a.enRetard
    ? 'En retard'
    : jour === jourParis(new Date())
      ? 'Aujourd’hui'
      : jour && date(jour);
  return (
    <div className={a.enRetard ? 'action alerte' : 'action'}>
      {[quand, texte].filter(Boolean).join(' · ')}
    </div>
  );
}

export function Carte({
  a,
  glisser,
  lacher,
}: {
  a: LigneOpportunite;
  // Absent for a closed record: it does not move.
  glisser?: ((e: DragEvent) => void) | undefined;
  lacher(): void;
}) {
  return (
    <article className="affaire" draggable={!!glisser} onDragStart={glisser} onDragEnd={lacher}>
      <span className="date">{montant(a.montant)}</span>
      <strong>
        <a href={adresse('opportunites', a.id)} draggable={false}>
          {a.titre}
        </a>
      </strong>
      <span>{ou(a.entreprise?.nom)}</span>
      <Priorite valeur={a.priorite} />
      <Suite a={a} />
    </article>
  );
}
