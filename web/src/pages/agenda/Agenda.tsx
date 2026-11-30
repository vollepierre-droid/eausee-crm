import { useState, type FormEvent } from 'react';
import type { Semaine } from '../../../../src/crm/agenda.js';
import { annonceEcriture, api, useDonnees } from '../../api.js';
import { Chargement, Titre } from '../commun.js';
import { Actions } from './Actions.js';
import { TYPES, type Gestes } from './commun.js';
import {
  instantParis,
  jourParis,
  lundiDe,
  memeHeure,
  nomJour,
  plusJours,
  titreSemaine,
} from './dates.js';
import { Grille } from './Grille.js';
import { Liste } from './Liste.js';
import { Tableau } from './Tableau.js';

const VUES = ['Jour', 'Semaine', 'Liste', 'Tableau'] as const;
const HEURE_NOUVELLE = 9 * 60 + 30;
type Message = { texte: string; erreur: boolean } | null;

export function Agenda() {
  const aujourdhui = jourParis(new Date());
  const [vue, setVue] = useState<(typeof VUES)[number]>('Semaine');
  const [ancre, setAncre] = useState(aujourdhui);
  const [blocs, setBlocs] = useState(true);
  const [message, setMessage] = useState<Message>(null);
  const [nouvelle, setNouvelle] = useState<{ titre: string; type: string; jour: string } | null>(
    null,
  );
  const lundi = lundiDe(ancre);
  const { donnees, erreur, relire } = useDonnees<Semaine>(
    `/api/agenda?du=${lundi}&au=${plusJours(lundi, 6)}`,
  );
  const semaine = Array.from({ length: 7 }, (_, i) => plusJours(lundi, i));
  // The weekend only shows when something is planned.
  const occupe = (j: string) =>
    !!donnees &&
    (donnees.rdv.some((r) => jourParis(new Date(r.debut)) === j) ||
      donnees.taches.some((t) => jourParis(new Date(t.echeance!)) === j));
  const jours = vue === 'Jour' ? [ancre] : semaine.filter((j, i) => i < 5 || occupe(j));

  const envoyer = async (appels: { chemin: string; body: unknown }[]) => {
    setMessage(null);
    let simulation = false;
    const echecs: string[] = [];
    for (const a of appels) {
      try {
        const r = await api<{ simulation: boolean }>(a.chemin, { method: 'POST', body: a.body });
        simulation ||= r.simulation;
      } catch (e) {
        echecs.push((e as Error).message);
      }
    }
    setMessage(
      echecs.length
        ? { texte: `${echecs.length} échec(s) : ${echecs[0]}`, erreur: true }
        : { texte: annonceEcriture({ simulation }), erreur: false },
    );
    relire();
    return echecs.length === 0 && !simulation;
  };
  const reporter = (id: string, echeance: string) => ({
    chemin: `/api/taches/${id}/reporter`,
    body: { echeance },
  });
  const gestes: Gestes = {
    fait: (t) => void envoyer([{ chemin: `/api/taches/${t.id}/fait`, body: {} }]),
    deplacer: (id, jour) => {
      const t = [...(donnees?.enRetard ?? []), ...(donnees?.taches ?? [])].find((x) => x.id === id);
      if (!t?.echeance || jourParis(new Date(t.echeance)) === jour) return;
      void envoyer([reporter(id, memeHeure(t.echeance, jour))]);
    },
  };
  const toutReporter = () => {
    const liste = donnees?.enRetard ?? [];
    if (!confirm(`Reporter les ${liste.length} tâches en retard à aujourd’hui ?`)) return;
    void envoyer(liste.map((t) => reporter(t.id, memeHeure(t.echeance!, aujourdhui))));
  };
  const creer = async (e: FormEvent) => {
    e.preventDefault();
    if (!nouvelle) return;
    const ok = await envoyer([
      {
        chemin: '/api/taches',
        body: {
          titre: nouvelle.titre,
          type: nouvelle.type,
          echeance: instantParis(nouvelle.jour, HEURE_NOUVELLE).toISOString(),
        },
      },
    ]);
    if (ok) setNouvelle(null);
  };
  const pas = vue === 'Jour' ? 1 : 7;

  return (
    <section className="page">
      <Titre surtitre="Agenda" titre="Vos rendez-vous d’un côté, vos actions de l’autre." />
      <div className="entete">
        <div className="ligne">
          <button aria-label="Précédent" onClick={() => setAncre(plusJours(ancre, -pas))}>
            ‹
          </button>
          <button aria-label="Suivant" onClick={() => setAncre(plusJours(ancre, pas))}>
            ›
          </button>
          <button onClick={() => setAncre(aujourdhui)}>Aujourd’hui</button>
          <h2>{vue === 'Jour' ? nomJour(ancre) : titreSemaine(lundi)}</h2>
        </div>
        <div className="ligne" role="group" aria-label="Affichage de l’agenda">
          {VUES.map((v) => (
            <button key={v} aria-pressed={vue === v} onClick={() => setVue(v)}>
              {v}
            </button>
          ))}
          <button
            className="principal"
            onClick={() => setNouvelle({ titre: '', type: 'tache', jour: ancre })}
          >
            Nouvelle tâche
          </button>
        </div>
      </div>
      {nouvelle && (
        <form className="carte ligne" onSubmit={(e) => void creer(e)}>
          <label className="champ">
            Sujet
            <input
              value={nouvelle.titre}
              onChange={(e) => setNouvelle({ ...nouvelle, titre: e.target.value })}
            />
          </label>
          <label className="champ">
            Type
            <select
              value={nouvelle.type}
              onChange={(e) => setNouvelle({ ...nouvelle, type: e.target.value })}
            >
              {Object.entries(TYPES).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label className="champ">
            Jour
            <input
              type="date"
              value={nouvelle.jour}
              onChange={(e) => setNouvelle({ ...nouvelle, jour: e.target.value })}
            />
          </label>
          <button
            type="submit"
            className="principal"
            disabled={!nouvelle.titre.trim() || !nouvelle.jour}
          >
            Ajouter
          </button>
        </form>
      )}
      {message && (
        <p
          className={message.erreur ? 'bandeau erreur' : 'bandeau'}
          role={message.erreur ? 'alert' : 'status'}
        >
          {message.texte}
        </p>
      )}
      {erreur && <Chargement erreur={erreur} />}
      {!donnees ? (
        !erreur && <Chargement erreur={null} />
      ) : vue === 'Liste' ? (
        <Liste jours={jours} data={donnees} gestes={gestes} />
      ) : vue === 'Tableau' ? (
        <Tableau data={donnees} gestes={gestes} />
      ) : (
        <>
          <label className="verrou">
            <input type="checkbox" checked={blocs} onChange={() => setBlocs(!blocs)} />
            Blocs « Secrétaire »
          </label>
          <div className="deux">
            <Grille jours={jours} data={donnees} blocs={blocs} gestes={gestes} />
            <Actions jours={jours} data={donnees} gestes={gestes} toutReporter={toutReporter} />
          </div>
        </>
      )}
    </section>
  );
}
