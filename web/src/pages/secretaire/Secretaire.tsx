import { useEffect, useState } from 'react';
import type { Journee } from '../../../../src/crm/journee.js';
import { useDonnees } from '../../api.js';
import { Chargement } from '../commun.js';
import { Colonne } from './Colonne.js';
import { useActions } from './ecriture.js';
import { EnTete } from './EnTete.js';
import { Frise } from './Frise.js';
import { Maintenant } from './Maintenant.js';
import { Bandeau } from './relances/Bandeau.js';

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
  const courante = j?.mode === 'bloc' ? j.courant?.tache?.id : undefined;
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
      <div className="sec-zones">
        <Frise j={j} maintenant={maintenant} />
        <div className="sec-milieu">
          <Bandeau
            mode={j.mode}
            finPlage={j.courant?.fin ?? null}
            ouverte={liste}
            basculer={() => setListe((o) => !o)}
            ouvrir={() => {}}
            tour={0}
            apresEcriture={relire}
          />
          {/* The open list takes the place of « Maintenant », except around a meeting. */}
          {(!liste || j.mode === 'rdv' || j.mode === 'fin') && (
            <Maintenant j={j} maintenant={maintenant} actions={actions} />
          )}
        </div>
        <Colonne j={j} actions={actions} />
      </div>
    </div>
  );
}
