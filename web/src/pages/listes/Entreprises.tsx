import { useState } from 'react';
import type { LigneEntreprise } from '../../../../src/crm/fiches.js';
import { useDonnees } from '../../api.js';
import { date } from '../../format.js';
import { adresse } from '../../route.js';
import { Chargement } from '../commun.js';
import { Priorite } from '../radar/Priorite.js';
import { libellePosition, Table, type Colonne } from './Table.js';

const noms = (l: LigneEntreprise) => {
  if (!l.contacts.length) return '—';
  const tete = l.contacts
    .slice(0, 2)
    .map((c) => c.nom)
    .join(', ');
  return l.contacts.length > 2 ? `${tete} + ${l.contacts.length - 2}` : tete;
};

const COLONNES: Colonne<LigneEntreprise>[] = [
  {
    titre: 'Nom',
    cellule: (l) => (
      <>
        <strong>{l.nom}</strong>
        <span className="sous">{[l.secteur, l.ville].filter(Boolean).join(' · ')}</span>
        <Priorite valeur={l.priorite} />
      </>
    ),
  },
  { titre: 'Contacts', cellule: noms },
  { titre: 'Opportunités ouvertes', cellule: (l) => l.opportunites },
  { titre: 'Position dans le cycle', cellule: (l) => libellePosition(l.position) },
  {
    titre: 'Dernier échange',
    cellule: (l) => (
      <>
        {date(l.dernierEchange)}
        {l.refroidit && <span className="badge alerte">Refroidit · {l.joursSansEchange} j</span>}
      </>
    ),
  },
];

export function Entreprises({ domaines }: { domaines: string[] }) {
  const { donnees, erreur } = useDonnees<LigneEntreprise[]>('/api/entreprises');
  const [filtres, setFiltres] = useState(false);
  const [domaine, setDomaine] = useState<string | null>(null);
  const [froid, setFroid] = useState(false);
  const lignes = donnees?.filter(
    (l) => (!domaine || l.domaine === domaine) && (!froid || l.refroidit),
  );
  return (
    <section className="page">
      <div className="ligne">
        <button aria-expanded={filtres} onClick={() => setFiltres(!filtres)}>
          Filtres
        </button>
        {!filtres && (domaine || froid) && <span className="badge">Liste filtrée</span>}
      </div>
      {filtres && (
        <div className="ligne" role="group" aria-label="Filtres des entreprises">
          {[null, ...domaines].map((d) => (
            <button key={d ?? 'tous'} aria-pressed={domaine === d} onClick={() => setDomaine(d)}>
              {d ?? 'Tous'}
            </button>
          ))}
          <button aria-pressed={froid} onClick={() => setFroid(!froid)}>
            Relations qui refroidissent
          </button>
        </div>
      )}
      {erreur && <Chargement erreur={erreur} />}
      {!lignes ? (
        !erreur && <Chargement erreur={null} />
      ) : lignes.length === 0 ? (
        <p className="carte vide">Aucune entreprise pour ces filtres.</p>
      ) : (
        <Table
          colonnes={COLONNES}
          lignes={lignes}
          ouvrir={(l) => (location.hash = adresse('entreprises', l.id))}
        />
      )}
    </section>
  );
}
