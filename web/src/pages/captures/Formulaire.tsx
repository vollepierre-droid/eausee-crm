import { peutEtreTache, type Engagement, type Valeurs } from './valeurs.js';

const LISTES = [
  ['participants', 'Participants (un par ligne)'],
  ['pointsCles', 'Points clés (un par ligne)'],
  ['decisions', 'Décisions (une par ligne)'],
] as const;

export function Formulaire({
  valeurs: f,
  fiche,
  changer,
}: {
  valeurs: Valeurs;
  fiche: boolean;
  changer: (f: Valeurs) => void;
}) {
  const ligne = (cle: string, e: Partial<Engagement>) =>
    changer({
      ...f,
      engagements: f.engagements.map((x) => {
        if (x.cle !== cle) return x;
        const apres = { ...x, ...e };
        // A line that becomes ours and dated is ticked; one that stops being so is not.
        if (!peutEtreTache(apres)) return { ...apres, tache: false };
        return peutEtreTache(x) || e.tache !== undefined ? apres : { ...apres, tache: true };
      }),
    });
  const suite = f.suite;
  return (
    <div className="cap-formulaire">
      <label className="champ">
        Résumé
        <textarea
          rows={3}
          maxLength={4000}
          value={f.resume}
          onChange={(e) => changer({ ...f, resume: e.target.value })}
        />
      </label>
      <div className="cap-colonnes">
        {LISTES.map(([cle, libelle]) => (
          <label key={cle} className="champ">
            {libelle}
            <textarea
              rows={3}
              value={f[cle].join('\n')}
              onChange={(e) => changer({ ...f, [cle]: e.target.value.split('\n') })}
            />
          </label>
        ))}
      </div>
      <fieldset>
        <legend>Engagements</legend>
        {f.engagements.map((x, i) => (
          <div key={x.cle} className="cap-engagement">
            <select
              aria-label={`Sens (engagement ${i + 1})`}
              value={x.sens}
              onChange={(e) => ligne(x.cle, { sens: e.target.value as Engagement['sens'] })}
            >
              <option value="nous">Nous</option>
              <option value="eux">Eux</option>
            </select>
            <input
              aria-label={`Engagement ${i + 1}`}
              maxLength={500}
              value={x.texte}
              onChange={(e) => ligne(x.cle, { texte: e.target.value })}
            />
            <input
              type="date"
              aria-label={`Échéance (engagement ${i + 1})`}
              value={x.echeance ?? ''}
              onChange={(e) => ligne(x.cle, { echeance: e.target.value || null })}
            />
            <label className="cap-case">
              <input
                type="checkbox"
                aria-label={`Créer une tâche (engagement ${i + 1})`}
                checked={x.tache}
                disabled={!peutEtreTache(x)}
                onChange={(e) => ligne(x.cle, { tache: e.target.checked })}
              />
              Tâche
            </label>
            <button
              className="nu"
              aria-label={`Retirer l’engagement ${i + 1}`}
              onClick={() =>
                changer({ ...f, engagements: f.engagements.filter((y) => y.cle !== x.cle) })
              }
            >
              Retirer
            </button>
          </div>
        ))}
        <button
          onClick={() =>
            changer({
              ...f,
              engagements: [
                ...f.engagements,
                {
                  cle: crypto.randomUUID(),
                  sens: 'nous',
                  texte: '',
                  echeance: null,
                  tache: false,
                },
              ],
            })
          }
        >
          Ajouter un engagement
        </button>
      </fieldset>
      <label className="cap-case">
        <input
          type="checkbox"
          checked={suite !== null}
          onChange={(e) =>
            changer({
              ...f,
              suite: e.target.checked ? { titre: '', type: 'appel', jour: '' } : null,
            })
          }
        />
        Prévoir une suite
      </label>
      {suite && (
        <div className="cap-engagement">
          <input
            aria-label="Titre de la suite"
            maxLength={500}
            value={suite.titre}
            onChange={(e) => changer({ ...f, suite: { ...suite, titre: e.target.value } })}
          />
          <select
            aria-label="Type de la suite"
            value={suite.type}
            onChange={(e) =>
              changer({
                ...f,
                suite: { ...suite, type: e.target.value as typeof suite.type },
              })
            }
          >
            <option value="appel">Appel</option>
            <option value="email">Mail</option>
            <option value="tache">Tâche</option>
          </select>
          <input
            type="date"
            aria-label="Date de la suite"
            value={suite.jour}
            onChange={(e) => changer({ ...f, suite: { ...suite, jour: e.target.value } })}
          />
        </div>
      )}
      <label className="cap-case">
        <input
          type="checkbox"
          checked={f.note && fiche}
          disabled={!fiche}
          onChange={(e) => changer({ ...f, note: e.target.checked })}
        />
        Écrire la note dans HubSpot
      </label>
      {!fiche && <p className="sous">Choisissez une fiche pour écrire une note.</p>}
    </div>
  );
}
