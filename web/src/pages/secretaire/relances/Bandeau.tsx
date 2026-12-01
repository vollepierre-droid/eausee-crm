import { useEffect, useState } from 'react';
import type { ActionPreparee, Relances } from '../../../../../src/crm/relances.js';
import type { Mode } from '../../../../../src/planification/mode.js';
import { useDonnees } from '../../../api.js';
import { heure } from '../temps.js';
import { File, type Filtre, type Nombre } from './File.js';
import { Ventilation } from './Ventilation.js';

export function Bandeau({
  mode,
  finPlage,
  ouverte,
  basculer,
  ouvrir,
  tour,
  apresEcriture,
}: {
  mode: Mode;
  finPlage: string | null;
  ouverte: boolean;
  basculer: () => void;
  ouvrir: (actions: ActionPreparee[], reportsJours: number[]) => void;
  // Changes when the queue must be read again.
  tour: number;
  apresEcriture: () => void;
}) {
  const { donnees, erreur, relire } = useDonnees<Relances>('/api/relances');
  const [filtre, setFiltre] = useState<Filtre>(null);
  const [nombre, setNombre] = useState<Nombre>(5);
  useEffect(() => {
    if (tour) relire();
  }, [tour, relire]);
  useEffect(() => {
    const minuteur = setInterval(relire, 60_000);
    return () => clearInterval(minuteur);
  }, [relire]);

  // Nothing competes with a meeting and its report.
  if (mode === 'rdv' || mode === 'fin') return null;

  const toutes = donnees?.actions ?? [];
  const filtrees = toutes.filter((a) => !filtre || a.source === filtre);
  const visibles = nombre === 'tout' ? filtrees : filtrees.slice(0, nombre);
  const protege = mode === 'fond';
  const lancer = (actions: ActionPreparee[]) => ouvrir(actions, donnees!.reportsJours);
  return (
    <section
      className={`carte sec-relances${ouverte ? ' ouverte' : ''}`}
      aria-label="À faire maintenant"
    >
      <div className="sec-bandeau">
        <button className="nu sec-bascule" aria-expanded={ouverte} onClick={basculer}>
          <strong>{ouverte ? '▾' : '▸'} À faire maintenant</strong>
          <span className="sous">
            {protege && finPlage
              ? `Disponible à partir de ${heure(finPlage)}`
              : donnees
                ? `${toutes.length} action(s) possible(s)`
                : 'Lecture…'}
          </span>
        </button>
        <Ventilation
          actions={visibles}
          dernierLot={donnees?.dernierLot ?? null}
          relire={() => {
            relire();
            apresEcriture();
          }}
        />
        <button
          className="principal"
          disabled={protege || !visibles.length}
          onClick={() => lancer(visibles)}
        >
          Enchaîner les relances
        </button>
      </div>
      {erreur && (
        <p className="bandeau erreur" role="alert">
          {erreur}
        </p>
      )}
      {ouverte && (
        <File
          toutes={toutes}
          visibles={visibles}
          attente={filtrees.length - visibles.length}
          filtre={filtre}
          filtrer={setFiltre}
          nombre={nombre}
          limiter={setNombre}
          bloque={protege}
          traiter={(a) => lancer([a])}
        />
      )}
    </section>
  );
}
