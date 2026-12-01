import { useState } from 'react';
import type { Accueil } from '../../../../src/crm/accueil.js';
import type { LigneOpportunite } from '../../../../src/crm/fiches.js';
import { useDonnees } from '../../api.js';
import { montant } from '../../format.js';
import { adresse } from '../../route.js';
import { Chargement } from '../commun.js';
import { useEcriture } from '../fiche/ecriture.js';
import type { EtapeLue } from '../fiche/FriseFiche.js';
import { COLONNES } from '../listes/Opportunites.js';
import { Table } from '../listes/Table.js';
import { SOUS_ETAPES } from '../../../../src/crm/radar.js';
import { api } from '../../api.js';
import { Colonnes, type Colonne, type Issue } from './Colonnes.js';
import { useProfil } from '../../profil.js';
import { Frise } from './Frise.js';

const FILTRES = {
  Toutes: () => true,
  'En retard': (a: LigneOpportunite) => a.enRetard,
  'Sans activité': (a: LigneOpportunite) => !a.prochaineAction.date,
};
type Filtre = keyof typeof FILTRES;

export function Cycle() {
  const opportunites = useDonnees<LigneOpportunite[]>('/api/opportunites');
  const etapes = useDonnees<EtapeLue[]>('/api/etapes');
  const resume = useDonnees<Accueil>('/api/crm/accueil');
  const { message, ecrire } = useEcriture(() => {
    opportunites.relire();
    resume.relire();
  });
  const { courant: profil } = useProfil();
  const [vue, setVue] = useState<'Colonnes' | 'Liste'>('Colonnes');
  const [choisie, setChoisie] = useState<string | null>(null);
  const [filtres, setFiltres] = useState(false);
  const [filtre, setFiltre] = useState<Filtre>('Toutes');
  const [closes, setCloses] = useState(false);
  const [echec, setEchec] = useState<string | null>(null);
  // The Radar sub-stage lives in the application: no HubSpot message here.
  const etiqueter = async (f: { type: string; id: string }, etapeRadar: string) => {
    setEchec(null);
    try {
      await api(`/api/suivis/${f.type}/${f.id}`, { method: 'PUT', body: { etapeRadar } });
      resume.relire();
    } catch (e) {
      setEchec((e as Error).message);
    }
  };
  const erreur = opportunites.erreur ?? etapes.erreur ?? resume.erreur;
  if (!opportunites.donnees || !etapes.donnees) return <Chargement erreur={erreur} />;

  const ouvertes = etapes.donnees.filter((e) => !e.clos);
  const connues = new Set(ouvertes.map((e) => e.id));
  const gardees = opportunites.donnees.filter(
    (a) => (a.clos === null || closes) && (a.clos !== null || FILTRES[filtre](a)),
  );
  // What waits for a first meeting is at the Radar, not in a pipeline column.
  const enCours = gardees.filter((a) => a.clos === null && !a.horsPipeline && !a.auRadar);
  const autres = enCours.filter((a) => !connues.has(a.etape));
  const finies = (clos: 'gagne' | 'perdu', nom: string): Colonne => ({
    id: clos,
    nom,
    etape: null,
    affaires: gardees.filter((a) => a.clos === clos && !a.horsPipeline),
  });
  const radar: Colonne[] = (resume.donnees?.radar.fiches ? SOUS_ETAPES : []).map((e) => ({
    id: e.id,
    nom: e.label,
    etape: null,
    affaires: [],
    radar: resume.donnees!.radar.fiches.filter((f) => f.etape === e.id),
  }));
  const colonnes: Colonne[] = [
    ...radar,
    ...ouvertes.map((e) => ({
      id: e.id,
      nom: e.label,
      etape: e.id,
      affaires: enCours.filter((a) => a.etape === e.id),
    })),
    ...(autres.length ? [{ id: 'autres', nom: 'Autres', etape: null, affaires: autres }] : []),
    ...(closes ? [finies('gagne', 'Gagnées'), finies('perdu', 'Perdues')] : []),
  ];
  // The earliest closing stage of each kind, as HubSpot orders them.
  const issues: Issue[] = [true, false].flatMap((gagne) => {
    const e = etapes.donnees!.find((x) => x.clos && x.gagne === gagne);
    return e ? [{ nom: gagne ? 'gagnée' : 'perdue', etape: e.id }] : [];
  });

  return (
    <section className="page">
      {resume.donnees && (
        <>
          <Frise
            radar={resume.donnees.radar}
            cases={resume.donnees.frise}
            issues={resume.donnees.issues}
            choisie={choisie}
            choisir={setChoisie}
          />
          <p className="ligne">
            <span>Total ouvert : {montant(resume.donnees.indicateurs.montant)}</span>
            <span>Prévision pondérée : {montant(resume.donnees.indicateurs.pondere)}</span>
          </p>
        </>
      )}
      <div className="entete">
        <div className="ligne">
          <button aria-expanded={filtres} onClick={() => setFiltres(!filtres)}>
            Filtres
          </button>
          {!filtres && (filtre !== 'Toutes' || closes) && (
            <span className="badge">Vue filtrée</span>
          )}
        </div>
        <div className="ligne" role="group" aria-label="Affichage">
          {(['Colonnes', 'Liste'] as const).map((v) => (
            <button key={v} aria-pressed={vue === v} onClick={() => setVue(v)}>
              {v}
            </button>
          ))}
        </div>
      </div>
      {filtres && (
        <div className="ligne" role="group" aria-label="Filtres des opportunités">
          {(Object.keys(FILTRES) as Filtre[]).map((f) => (
            <button key={f} aria-pressed={filtre === f} onClick={() => setFiltre(f)}>
              {f}
            </button>
          ))}
          <button aria-pressed={closes} onClick={() => setCloses(!closes)}>
            Clôturées
          </button>
        </div>
      )}
      {erreur && <Chargement erreur={erreur} />}
      {message && (
        <p
          className={message.erreur ? 'bandeau erreur' : 'bandeau'}
          role={message.erreur ? 'alert' : 'status'}
        >
          {message.texte}
        </p>
      )}
      {echec && (
        <p className="bandeau erreur" role="alert">
          {echec}
        </p>
      )}
      {vue === 'Colonnes' ? (
        <Colonnes
          colonnes={colonnes}
          issues={issues}
          choisie={choisie}
          etiqueter={(f, etape) => void etiqueter(f, etape)}
          deplacer={(a, etape) =>
            void ecrire(`/api/affaires/${a.id}/etape`, 'POST', {
              etape,
              ...(profil ? { auteurId: profil } : {}),
            })
          }
        />
      ) : gardees.length === 0 ? (
        <p className="carte vide">Aucune opportunité pour ces filtres.</p>
      ) : (
        <Table
          colonnes={COLONNES}
          lignes={gardees}
          ouvrir={(a) => (location.hash = adresse('opportunites', a.id))}
        />
      )}
    </section>
  );
}
