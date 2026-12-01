import type { LigneOpportunite } from '../../../../src/crm/fiches.js';
import { useDonnees } from '../../api.js';
import { date, montant, ou } from '../../format.js';
import { adresse } from '../../route.js';
import { Chargement } from '../commun.js';
import { Priorite } from '../radar/Priorite.js';
import { libellePosition, Table, type Colonne } from './Table.js';

export const COLONNES: Colonne<LigneOpportunite>[] = [
  {
    titre: 'Opportunité',
    cellule: (l) => (
      <>
        <strong>{l.titre}</strong>
        <span className="sous">{ou(l.entreprise?.nom)}</span>
        <Priorite valeur={l.priorite} />
      </>
    ),
  },
  { titre: 'Position', cellule: (l) => libellePosition(l.position, l.horsPipeline) },
  { titre: 'Montant', cellule: (l) => montant(l.montant) },
  {
    titre: 'Prochaine activité',
    cellule: ({ prochaineAction: a, enRetard }) =>
      a.texte || a.date ? (
        <>
          {ou(a.texte)}
          {a.date && <span className="sous">{date(a.date)}</span>}
          {enRetard && <span className="badge alerte">En retard</span>}
        </>
      ) : (
        <span className="sous">Aucune activité prévue</span>
      ),
  },
];

export function Opportunites() {
  const { donnees, erreur } = useDonnees<LigneOpportunite[]>('/api/opportunites');
  return (
    <section className="page">
      {erreur && <Chargement erreur={erreur} />}
      {!donnees ? (
        !erreur && <Chargement erreur={null} />
      ) : donnees.length === 0 ? (
        <p className="carte vide">Aucune opportunité à afficher.</p>
      ) : (
        <Table
          colonnes={COLONNES}
          lignes={donnees}
          ouvrir={(l) => (location.hash = adresse('opportunites', l.id))}
        />
      )}
    </section>
  );
}
