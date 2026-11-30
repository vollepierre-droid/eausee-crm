import { useState } from 'react';
import type { Pipeline as Donnees } from '../../../src/crm/lectures.js';
import { annonceEcriture, api, useDonnees } from '../api.js';
import { date, montant } from '../format.js';
import { Chargement, Titre } from './commun.js';

type Affaire = Donnees['affaires'][number];

function Suite({ a }: { a: Affaire }) {
  const { texte, date: jour } = a.prochaineAction;
  if (!texte && !jour) return <div className="action alerte">Aucune action planifiée</div>;
  return (
    <div className={a.enRetard ? 'action alerte' : 'action'}>
      {a.enRetard ? 'En retard · ' : ''}
      {jour ? `${date(jour)} · ` : ''}
      {texte}
    </div>
  );
}

const Organisation = ({ a }: { a: Affaire }) =>
  a.entrepriseId ? <a href={`#/organisations/${a.entrepriseId}`}>{a.organisation}</a> : <>—</>;

export function Pipeline() {
  const { donnees, erreur, relire } = useDonnees<Donnees>('/api/pipeline');
  const [vue, setVue] = useState<'Étapes' | 'Liste'>('Étapes');
  const [message, setMessage] = useState<{ texte: string; erreur: boolean } | null>(null);
  if (!donnees) return <Chargement erreur={erreur} />;
  const deplacer = (a: Affaire, etape: string) => {
    setMessage(null);
    api<{ simulation: boolean }>(`/api/affaires/${a.id}/etape`, {
      method: 'POST',
      body: { etape },
    }).then(
      (r) => {
        setMessage({ texte: annonceEcriture(r), erreur: false });
        relire();
      },
      (e: Error) => setMessage({ texte: e.message, erreur: true }),
    );
  };
  const ouvertes = donnees.etapes.filter((e) => !e.clos);
  const connues = new Set(ouvertes.map((e) => e.id));
  const autres = donnees.affaires.filter((a) => !connues.has(a.etape));
  const colonnes = [
    ...ouvertes.map((e) => ({
      id: e.id,
      nom: e.label,
      affaires: donnees.affaires.filter((a) => a.etape === e.id),
    })),
    ...(autres.length ? [{ id: 'autres', nom: 'Autres', affaires: autres }] : []),
  ];
  const nomEtape = (id: string) => donnees.etapes.find((e) => e.id === id)?.label ?? 'Autres';
  const choix = (a: Affaire) => (
    <select
      aria-label={`Déplacer ${a.titre}`}
      value={a.etape}
      onChange={(e) => deplacer(a, e.target.value)}
    >
      {!donnees.etapes.some((e) => e.id === a.etape) && <option value={a.etape}>Autres</option>}
      {donnees.etapes.map((e) => (
        <option key={e.id} value={e.id}>
          {e.label}
        </option>
      ))}
    </select>
  );
  return (
    <section className="page">
      <div className="entete">
        <Titre surtitre="Pipeline" titre="Chaque affaire a une prochaine date." />
        <div className="ligne" role="group" aria-label="Vue">
          {(['Étapes', 'Liste'] as const).map((v) => (
            <button key={v} aria-pressed={vue === v} onClick={() => setVue(v)}>
              {v}
            </button>
          ))}
        </div>
      </div>
      {erreur && <Chargement erreur={erreur} />}
      {message && (
        <p
          className={message.erreur ? 'bandeau erreur' : 'bandeau'}
          role={message.erreur ? 'alert' : 'status'}
        >
          {message.texte}
        </p>
      )}
      {vue === 'Étapes' ? (
        <div className="colonnes">
          {colonnes.map((c) => (
            <section key={c.id} className="colonne" aria-label={c.nom}>
              <h2>
                {c.nom} <span className="sous">{c.affaires.length} affaire(s)</span>
              </h2>
              {c.affaires.map((a) => (
                <article key={a.id} className="affaire">
                  <strong>{a.titre}</strong>
                  <span>
                    <Organisation a={a} /> · {montant(a.montant)}
                  </span>
                  <Suite a={a} />
                  {choix(a)}
                </article>
              ))}
            </section>
          ))}
        </div>
      ) : (
        <div className="carte tableau">
          <table>
            <thead>
              <tr>
                <th>Affaire</th>
                <th>Organisation</th>
                <th>Étape</th>
                <th>Montant</th>
                <th>Prochaine action</th>
              </tr>
            </thead>
            <tbody>
              {donnees.affaires.map((a) => (
                <tr key={a.id}>
                  <td>
                    <strong>{a.titre}</strong>
                  </td>
                  <td>
                    <Organisation a={a} />
                  </td>
                  <td>
                    <span className="sous">{nomEtape(a.etape)}</span>
                    {choix(a)}
                  </td>
                  <td>{montant(a.montant)}</td>
                  <td>
                    <Suite a={a} />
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
