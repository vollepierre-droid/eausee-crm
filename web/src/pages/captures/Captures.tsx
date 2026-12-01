import { useEffect } from 'react';
import type { CaptureVue } from '../../../../src/crm/captures.js';
import { useDonnees } from '../../api.js';
import { ATraiter } from './ATraiter.js';
import { Saisie } from './Saisie.js';

// The bottom line of the Secretary: write now, sort later.
export function Captures({
  inactif,
  ouvrir,
  tour,
}: {
  inactif: boolean;
  ouvrir: (c: CaptureVue) => void;
  // Changes when the list must be read again.
  tour: number;
}) {
  const { donnees, erreur, relire } = useDonnees<CaptureVue[]>('/api/captures');
  useEffect(() => {
    if (tour) relire();
  }, [tour, relire]);
  useEffect(() => {
    const minuteur = setInterval(relire, 10_000);
    return () => clearInterval(minuteur);
  }, [relire]);
  return (
    <div className="carte cap-pied">
      <Saisie inactif={inactif} apres={relire} />
      <ATraiter captures={donnees ?? []} ouvrir={ouvrir} />
      {erreur && (
        <span className="bandeau erreur" role="alert">
          {erreur}
        </span>
      )}
    </div>
  );
}
