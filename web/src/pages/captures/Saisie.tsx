import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { CaptureVue } from '../../../../src/crm/captures.js';
import { api } from '../../api.js';
import { TYPES } from './libelles.js';

const CHOIX = ['note', 'idee', 'promesse', 'a_faire'] as const;

export function Saisie({ inactif, apres }: { inactif: boolean; apres: () => void }) {
  const [type, setType] = useState<CaptureVue['type']>('note');
  const [texte, setTexte] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [dictee, setDictee] = useState(false);
  const champ = useRef<HTMLInputElement>(null);
  const occupe = useRef(false);

  const dicter = () => {
    champ.current?.focus();
    setDictee(true);
  };
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (inactif || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return;
      const lettre = e.key.toLowerCase();
      if (lettre !== 'n' && lettre !== 'd') return;
      // Without this the letter would land in the field just focused.
      e.preventDefault();
      if (lettre === 'd') dicter();
      else champ.current?.focus();
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  });

  const enregistrer = async (e: FormEvent) => {
    e.preventDefault();
    if (occupe.current || !texte.trim()) return;
    occupe.current = true;
    setErreur(null);
    try {
      await api('/api/captures', { method: 'POST', body: { type, texte } });
      // What was typed meanwhile stays.
      setTexte((actuel) => (actuel === texte ? '' : actuel));
      setDictee(false);
      apres();
    } catch (x) {
      setErreur((x as Error).message);
    } finally {
      occupe.current = false;
    }
  };

  return (
    <form className="cap-saisie" onSubmit={(e) => void enregistrer(e)}>
      <span className="surtitre">Capture · N</span>
      <select
        aria-label="Type"
        value={type}
        onChange={(e) => setType(e.target.value as CaptureVue['type'])}
      >
        {CHOIX.map((t) => (
          <option key={t} value={t}>
            {TYPES[t]}
          </option>
        ))}
      </select>
      <input
        ref={champ}
        aria-label="Texte à capturer"
        placeholder="Écrivez en vrac, on classera ensuite."
        maxLength={20000}
        value={texte}
        onChange={(e) => setTexte(e.target.value)}
      />
      <button type="button" onClick={dicter}>
        Dicter · D
      </button>
      <button type="submit" className="principal" disabled={!texte.trim()}>
        Enregistrer
      </button>
      {dictee && <span className="sous">Dictez avec le raccourci de dictée du Mac.</span>}
      {erreur && (
        <span className="bandeau erreur" role="alert">
          {erreur}
        </span>
      )}
    </form>
  );
}
