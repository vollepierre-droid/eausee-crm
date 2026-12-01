import { useEffect, useState } from 'react';
import type { CaptureVue } from '../../../../src/crm/captures.js';
import type { Journee } from '../../../../src/crm/journee.js';
import type { ActionPreparee } from '../../../../src/crm/relances.js';
import { useDonnees } from '../../api.js';
import { useCaptures } from '../captures/Captures.js';
import { Saisie } from '../captures/Saisie.js';
import { Panneau } from '../captures/Panneau.js';
import { lireCompteRendu } from '../captures/useCompteRendu.js';
import { Chargement } from '../commun.js';
import { useActions } from './ecriture.js';
import { EnTete } from './EnTete.js';
import { Attention } from './Attention.js';
import { Maintenant } from './Maintenant.js';
import { Bandeau } from './relances/Bandeau.js';
import { Sequence } from './relances/Sequence.js';
import { Suite } from './Suite.js';
import { Ventes } from './Ventes.js';

export function Secretaire() {
  const { donnees: j, erreur, relire } = useDonnees<Journee>('/api/journee');
  const actions = useActions(relire);
  const [maintenant, setMaintenant] = useState(() => new Date());
  useEffect(() => {
    const horloge = setInterval(() => setMaintenant(new Date()), 1000);
    const lecture = setInterval(relire, 30_000);
    return () => {
      clearInterval(horloge);
      clearInterval(lecture);
    };
  }, [relire]);

  const [liste, setListe] = useState(false);
  const [sequence, setSequence] = useState<{
    actions: ActionPreparee[];
    reportsJours: number[];
  } | null>(null);
  const [tour, setTour] = useState(0);
  const captures = useCaptures(tour);
  const [panneau, setPanneau] = useState<{
    capture: CaptureVue | null;
    rendezVousId?: string;
  } | null>(null);
  const [erreurCapture, setErreurCapture] = useState<string | null>(null);
  const compteRendu = async (rendezVousId: string) => {
    setErreurCapture(null);
    try {
      // Opening before the notes are read could write over them.
      setPanneau({ capture: await lireCompteRendu(rendezVousId), rendezVousId });
    } catch (e) {
      setErreurCapture((e as Error).message);
    }
  };
  // While a window is open, even hidden, the shortcuts act on nothing behind it.
  const courante = j?.mode === 'bloc' && !sequence && !panneau ? j.courant?.tache?.id : undefined;
  const { fait, reporter } = actions;
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (!courante || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      // Typing, or pressing a focused control, keeps its usual meaning.
      const cible = e.target as HTMLElement;
      if (cible.closest('input, textarea, select, button, a, [contenteditable]')) return;
      if (e.key === ' ') {
        e.preventDefault();
        void fait(courante);
      } else if (e.key.toLowerCase() === 'r') void reporter(courante);
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  });

  if (!j) return <Chargement erreur={erreur} />;
  return (
    <div className="secretaire">
      {erreur && <Chargement erreur={erreur} />}
      <EnTete j={j} maintenant={maintenant} />
      <div className="sec-deux">
        <div className="sec-gauche">
          <Bandeau
            mode={j.mode}
            finPlage={j.courant?.fin ?? null}
            ouverte={liste}
            basculer={() => setListe((o) => !o)}
            ouvrir={(a, reportsJours) => setSequence({ actions: a, reportsJours })}
            tour={tour}
            apresEcriture={relire}
          />
          {/* The open list takes the place of « Maintenant », except around a meeting. */}
          {(!liste || j.mode === 'rdv' || j.mode === 'fin') && (
            <Maintenant
              j={j}
              maintenant={maintenant}
              actions={actions}
              compteRendu={(id) => void compteRendu(id)}
            />
          )}
        </div>
        <div className="sec-droite">
          <Suite j={j} maintenant={maintenant} actions={actions} />
          <Ventes lecture={j.maintenant} />
          <Attention
            j={j}
            captures={captures.donnees ?? []}
            ouvrirCapture={(capture) => setPanneau({ capture })}
            compteRendu={(id) => void compteRendu(id)}
          />
          <section className="carte" aria-label="Capturer">
            <Saisie inactif={sequence !== null || panneau !== null} apres={captures.relire} />
            {captures.erreur && (
              <p className="bandeau erreur" role="alert">
                {captures.erreur}
              </p>
            )}
          </section>
        </div>
      </div>
      {erreurCapture && <Chargement erreur={erreurCapture} />}
      {panneau && (
        <Panneau
          key={panneau.capture?.id ?? panneau.rendezVousId}
          capture={panneau.capture}
          nouveau={{ type: 'compte_rendu', rendezVousId: panneau.rendezVousId }}
          fermer={() => {
            setPanneau(null);
            setTour((t) => t + 1);
            relire();
          }}
        />
      )}
      {sequence && (
        <Sequence
          {...sequence}
          masquee={j.mode === 'rdv' || j.mode === 'fin'}
          fermer={() => {
            setSequence(null);
            setTour((t) => t + 1);
            relire();
          }}
        />
      )}
    </div>
  );
}
