import { useCallback, useEffect, useRef, useState } from 'react';
import type { CaptureVue } from '../../../../src/crm/captures.js';
import { api } from '../../api.js';

export type Nouveau = {
  type: CaptureVue['type'];
  entrepriseId?: string | undefined;
  rendezVousId?: string | undefined;
};
const DELAI_MS = 1000;
type Changement = { entrepriseId?: string | null; brouillon?: Record<string, unknown> };

// The text on screen, saved shortly after typing, on leaving and on unmounting. Saves follow
// one another: each one needs the version the previous one returned.
export function useCapture(initiale: CaptureVue | null, nouveau: Nouveau) {
  const [capture, setCapture] = useState(initiale);
  const [texte, setTexte] = useState(initiale?.texte ?? '');
  const [erreur, setErreur] = useState<string | null>(null);
  const courante = useRef(initiale);
  const saisi = useRef(texte);
  const enAttente = useRef<Changement>({});
  const file = useRef<Promise<unknown>>(Promise.resolve());
  const minuteur = useRef<ReturnType<typeof setTimeout>>(undefined);
  const origine = useRef(nouveau);

  const adopter = useCallback((c: CaptureVue) => {
    courante.current = c;
    setCapture(c);
  }, []);

  const enregistrer = useCallback(() => {
    clearTimeout(minuteur.current);
    const tour = file.current.then(async () => {
      const c = courante.current;
      const t = saisi.current;
      const autres = enAttente.current;
      const nouveauTexte = t.trim() !== '' && t.trim() !== (c?.texte ?? '');
      if (!nouveauTexte && !Object.keys(autres).length) return c;
      // Nothing to attach a change to before the first words.
      if (!c && !t.trim()) return null;
      enAttente.current = {};
      try {
        const apres = c
          ? await api<CaptureVue>(`/api/captures/${c.id}`, {
              method: 'PATCH',
              body: { version: c.version, ...(nouveauTexte ? { texte: t } : {}), ...autres },
            })
          : await api<CaptureVue>('/api/captures', {
              method: 'POST',
              body: { ...origine.current, texte: t },
            });
        adopter(apres);
        setErreur(null);
        // A record or a form chosen before the capture existed is saved next.
        if (!c && Object.keys(autres).length) {
          const suite = await api<CaptureVue>(`/api/captures/${apres.id}`, {
            method: 'PATCH',
            body: { version: apres.version, ...autres },
          });
          adopter(suite);
          return suite;
        }
        return apres;
      } catch (e) {
        enAttente.current = { ...autres, ...enAttente.current };
        setErreur(`Texte non enregistré. ${(e as Error).message}`);
        return null;
      }
    });
    file.current = tour;
    return tour;
  }, [adopter]);

  const prevoir = useCallback(() => {
    clearTimeout(minuteur.current);
    minuteur.current = setTimeout(() => void enregistrer(), DELAI_MS);
  }, [enregistrer]);
  const changer = (t: string) => {
    saisi.current = t;
    setTexte(t);
    prevoir();
  };
  const modifier = useCallback(
    (c: Changement) => {
      enAttente.current = { ...enAttente.current, ...c };
      prevoir();
    },
    [prevoir],
  );

  useEffect(() => {
    // Reloading within the second would lose the last words: the browser asks first.
    const quitter = (e: BeforeUnloadEvent) => {
      const t = saisi.current.trim();
      if (t && t !== (courante.current?.texte ?? '')) e.preventDefault();
    };
    window.addEventListener('beforeunload', quitter);
    return () => {
      window.removeEventListener('beforeunload', quitter);
      void enregistrer();
    };
  }, [enregistrer]);

  return { capture, texte, erreur, changer, modifier, enregistrer, adopter };
}
