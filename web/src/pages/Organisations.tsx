import { useState } from 'react';
import type { LigneOrganisation } from '../../../src/crm/lectures.js';
import { useDonnees } from '../api.js';
import { date } from '../format.js';
import { Action, Chargement, Domaine, Rythme, Titre } from './commun.js';

export function Organisations({ domaines }: { domaines: string[] }) {
  const [domaine, setDomaine] = useState<string | null>(null);
  const [froid, setFroid] = useState(false);
  const filtres = new URLSearchParams({
    ...(domaine ? { domaine } : {}),
    ...(froid ? { refroidit: '1' } : {}),
  }).toString();
  const { donnees, erreur } = useDonnees<LigneOrganisation[]>(
    `/api/organisations${filtres ? `?${filtres}` : ''}`,
  );
  return (
    <section className="page">
      <Titre surtitre="Organisations" titre="Toutes les relations qui comptent." />
      <div className="ligne" role="group" aria-label="Filtres">
        {[null, ...domaines].map((d) => (
          <button key={d ?? 'tous'} aria-pressed={domaine === d} onClick={() => setDomaine(d)}>
            {d ?? 'Tous'}
          </button>
        ))}
        <button aria-pressed={froid} onClick={() => setFroid(!froid)}>
          Relations qui refroidissent
        </button>
      </div>
      {!donnees ? (
        <Chargement erreur={erreur} />
      ) : donnees.length === 0 ? (
        <p className="carte vide">Aucune organisation pour ces filtres.</p>
      ) : (
        <div className="carte tableau">
          <table>
            <thead>
              <tr>
                <th>Organisation</th>
                <th>Domaine</th>
                <th>Personnes</th>
                <th>Dernier échange</th>
                <th>Rythme</th>
                <th>Prochaine action</th>
              </tr>
            </thead>
            <tbody>
              {donnees.map((o) => (
                <tr key={o.id}>
                  <td>
                    <a href={`#/organisations/${o.id}`}>
                      <strong>{o.nom}</strong>
                    </a>
                    <span className="sous">{[o.secteur, o.ville].filter(Boolean).join(' · ')}</span>
                  </td>
                  <td>
                    <Domaine nom={o.domaine} />
                  </td>
                  <td>{o.nbPersonnes}</td>
                  <td>{date(o.dernierEchange)}</td>
                  <td>
                    <Rythme o={o} />
                  </td>
                  <td>
                    <Action a={o.prochaineAction} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
