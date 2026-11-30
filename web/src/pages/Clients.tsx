import { useState } from 'react';
import type { Fiche, LigneOrganisation } from '../../../src/crm/lectures.js';
import { useDonnees } from '../api.js';
import { date, ou } from '../format.js';
import { Action, Chargement, Rythme, Titre } from './commun.js';

function Panneau({ id }: { id: string }) {
  const { donnees, erreur } = useDonnees<Fiche>(`/api/organisations/${id}`);
  return (
    <aside className="carte" aria-label="Client sélectionné">
      <div className="surtitre">Personnes</div>
      {!donnees ? (
        <Chargement erreur={erreur} />
      ) : (
        <>
          <h2>{donnees.organisation.nom}</h2>
          <ul className="liste">
            {donnees.personnes.map((p) => (
              <li key={p.id}>
                <strong>{p.nom}</strong>
                <span className="sous">{ou(p.fonction)}</span>
                <span className="date">{p.telephone ?? p.email ?? '—'}</span>
              </li>
            ))}
          </ul>
          {donnees.personnes.length === 0 && <p>Aucune personne.</p>}
          <a className="bouton principal" href={`#/organisations/${id}`}>
            Ouvrir la fiche
          </a>
        </>
      )}
    </aside>
  );
}

export function Clients() {
  const { donnees, erreur } = useDonnees<LigneOrganisation[]>('/api/organisations?client=1');
  const [recherche, setRecherche] = useState('');
  const [choisi, setChoisi] = useState<string | null>(null);
  const q = recherche.trim().toLowerCase();
  const lignes =
    donnees?.filter((o) => `${o.nom} ${o.ville ?? ''}`.toLowerCase().includes(q)) ?? [];
  const courant = lignes.find((o) => o.id === choisi) ?? lignes[0];
  return (
    <section className="page">
      <div className="entete">
        <Titre surtitre="Nos clients" titre="Ceux qui ont choisi la REUS." />
        <label className="champ">
          Rechercher un client
          <input value={recherche} onChange={(e) => setRecherche(e.target.value)} />
        </label>
      </div>
      {!donnees ? (
        <Chargement erreur={erreur} />
      ) : !courant ? (
        <p className="carte vide">Aucun client à afficher.</p>
      ) : (
        <div className="deux">
          <div className="carte tableau">
            <table>
              <thead>
                <tr>
                  <th>Organisation</th>
                  <th>Affaires gagnées</th>
                  <th>Dernier échange</th>
                  <th>Rythme</th>
                  <th>Prochaine action</th>
                </tr>
              </thead>
              <tbody>
                {lignes.map((o) => (
                  <tr key={o.id} className={o.id === courant.id ? 'choisie' : undefined}>
                    <td>
                      <button
                        className="nu"
                        aria-pressed={o.id === courant.id}
                        onClick={() => setChoisi(o.id)}
                      >
                        {o.nom}
                      </button>
                      <span className="sous">
                        {[o.secteur, o.ville].filter(Boolean).join(' · ')}
                      </span>
                    </td>
                    <td>{o.affairesGagnees}</td>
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
          <Panneau id={courant.id} />
        </div>
      )}
    </section>
  );
}
