import { useCallback, useEffect, useRef, useState } from 'react';
import type { CaptureVue } from '../../../../src/crm/captures.js';
import { api } from '../../api.js';

export type Nouveau = {
  type: CaptureVue['type'];
  entrepriseId?: string | undefined;
  contactId?: string | undefined;
  rendezVousId?: string | undefined;
};
const DELAI_MS = 1000;
type Changement = { entrepriseId?: string | null; brouillon?: Record<string, unknown> };
const REUNIES = 'Ce texte avait changé ailleurs : les deux versions ont été réunies.';
const ESSAIS = 3;

// Two versions of one text, from a common start: neither side is dropped.
function reunir(base: string, ailleurs: string, ici: string): string {
  if (ailleurs === base || ici.includes(ailleurs)) return ici;
  if (ici === base || ailleurs.includes(ici)) return ailleurs;
  return `${ailleurs}\n\n${ici}`;
}

// The text on screen, saved shortly after typing, on leaving and on unmounting. Saves follow
// one another: each one needs the version the previous one returned.
export function useCapture(initiale: CaptureVue | null, nouveau: Nouveau) {
  const [capture, setCapture] = useState(initiale);
  const [texte, setTexte] = useState(initiale?.texte ?? '');
  const [erreur, setErreur] = useState<string | null>(null);
  const [avis, setAvis] = useState<string | null>(null);
  const courante = useRef(initiale);
  const saisi = useRef(texte);
  const enAttente = useRef<Changement>({});
  const file = useRef<Promise<unknown>>(Promise.resolve());
  const minuteur = useRef<ReturnType<typeof setTimeout>>(undefined);
  const origine = useRef(nouveau);

  const adopter = useCallback((c: CaptureVue) => {
    const avant = courante.current;
    // An answer that left before a newer save says nothing anymore.
    if (avant?.id === c.id && c.version < avant.version) return;
    courante.current = c;
    setCapture(c);
  }, []);
  const remplacer = useCallback((t: string) => {
    saisi.current = t;
    setTexte(t);
  }, []);

  // Takes in what happened elsewhere, keeping the words typed here.
  const rattraper = useCallback(
    (base: string, ailleurs: CaptureVue) => {
      const ici = saisi.current.trim();
      const reuni = reunir(base, ailleurs.texte, ici);
      if (reuni !== ici && ici !== base) setAvis(REUNIES);
      else if (reuni !== ailleurs.texte && ailleurs.texte !== base) setAvis(REUNIES);
      courante.current = ailleurs;
      setCapture(ailleurs);
      remplacer(reuni);
    },
    [remplacer],
  );

  const envoyer = useCallback(
    async (autres: Changement): Promise<CaptureVue | null> => {
      for (let essai = 1; ; essai++) {
        const c = courante.current;
        const t = saisi.current;
        const nouveauTexte = t.trim() !== '' && t.trim() !== (c?.texte ?? '');
        if (c && !nouveauTexte && !Object.keys(autres).length) return c;
        // Nothing to attach a change to before the first words.
        if (!c && !t.trim()) return null;
        try {
          if (c) {
            const apres = await api<CaptureVue>(`/api/captures/${c.id}`, {
              method: 'PATCH',
              body: { version: c.version, ...(nouveauTexte ? { texte: t } : {}), ...autres },
            });
            adopter(apres);
            return apres;
          }
          const apres = await api<CaptureVue>('/api/captures', {
            method: 'POST',
            body: { ...origine.current, texte: t },
          });
          // The meeting already had an open report: join the two instead of replacing it.
          if (apres.texte !== t.trim()) rattraper('', apres);
          else adopter(apres);
          // A record or a form chosen before the capture existed is saved next.
          if (apres.texte === t.trim() && !Object.keys(autres).length) return apres;
        } catch (e) {
          const statut = (e as { statut?: number }).statut;
          if (!c || essai >= ESSAIS || (statut !== 409 && statut !== 404)) throw e;
          const lue = (await api<CaptureVue[]>('/api/captures')).find((x) => x.id === c.id);
          if (lue) {
            rattraper(c.texte, lue);
          } else {
            // Treated or set aside elsewhere: words typed since start a new capture.
            courante.current = null;
            setCapture(null);
            if (t.trim() === c.texte) return null;
          }
        }
      }
    },
    [adopter, rattraper],
  );

  const enregistrer = useCallback(() => {
    clearTimeout(minuteur.current);
    const tour = file.current.then(async () => {
      const autres = enAttente.current;
      enAttente.current = {};
      try {
        const r = await envoyer(autres);
        setErreur(null);
        return r;
      } catch (e) {
        enAttente.current = { ...autres, ...enAttente.current };
        setErreur(`Texte non enregistré. ${(e as Error).message}`);
        return null;
      }
    });
    file.current = tour;
    return tour;
  }, [envoyer]);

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

  return { capture, texte, erreur, avis, changer, modifier, enregistrer, adopter };
}
