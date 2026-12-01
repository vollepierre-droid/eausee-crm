import { useEffect, useState } from 'react';
import type { CaptureVue } from '../../../../src/crm/captures.js';
import { api } from '../../api.js';

const RELIRE_MS = 5000;

export const lireCompteRendu = (rendezVousId: string) =>
  api<CaptureVue | null>(`/api/rendez-vous/${rendezVousId}/compte-rendu`);

// « Not read yet » and « no report » differ. A failed read is tried again.
export function useCompteRendu(rendezVousId: string) {
  const [lu, setLu] = useState<{
    id: string;
    pret: boolean;
    capture: CaptureVue | null;
    erreur: string | null;
  }>({ id: rendezVousId, pret: false, capture: null, erreur: null });
  const [essai, setEssai] = useState(0);
  useEffect(() => {
    let actif = true;
    let minuteur: ReturnType<typeof setTimeout>;
    lireCompteRendu(rendezVousId).then(
      (capture) => actif && setLu({ id: rendezVousId, pret: true, capture, erreur: null }),
      (e: Error) => {
        if (!actif) return;
        setLu({ id: rendezVousId, pret: false, capture: null, erreur: e.message });
        minuteur = setTimeout(() => setEssai((n) => n + 1), RELIRE_MS);
      },
    );
    return () => {
      actif = false;
      clearTimeout(minuteur);
    };
  }, [rendezVousId, essai]);
  return lu.id === rendezVousId ? lu : { ...lu, pret: false, capture: null, erreur: null };
}
