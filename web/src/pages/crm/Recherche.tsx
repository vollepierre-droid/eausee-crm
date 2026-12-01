import { useEffect, useId, useState } from 'react';
import type { Resultat } from '../../../../src/crm/recherche.js';
import { useDonnees } from '../../api.js';
import { adresse, VUE_DE } from '../../route.js';

const TYPES = { entreprise: 'Entreprise', contact: 'Contact', affaire: 'Opportunité' } as const;
const MIN = 2;

export function Recherche() {
  const [q, setQ] = useState('');
  const [ouverte, setOuverte] = useState(true);
  const [actif, setActif] = useState(0);
  const liste = useId();
  const cherche = q.trim();
  const { donnees } = useDonnees<Resultat[]>(
    cherche.length >= MIN ? `/api/recherche?q=${encodeURIComponent(cherche)}` : null,
  );
  const resultats = cherche.length >= MIN && ouverte ? donnees : null;
  useEffect(() => setActif(0), [donnees]);

  const aller = (r: Resultat) => {
    location.hash = adresse(VUE_DE[r.type], r.id);
    setQ('');
  };
  const touche = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') return setOuverte(false);
    if (!resultats?.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActif(Math.min(actif + 1, resultats.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActif(Math.max(actif - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      aller(resultats[actif]!);
    }
  };
  return (
    <div className="recherche">
      <input
        type="search"
        role="combobox"
        aria-label="Rechercher"
        aria-expanded={resultats !== null}
        aria-controls={liste}
        aria-activedescendant={resultats?.length ? `${liste}-${actif}` : undefined}
        placeholder="Entreprise, contact, opportunité"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOuverte(true);
        }}
        onKeyDown={touche}
      />
      {resultats && (
        <ul id={liste} role="listbox" aria-label="Résultats" className="recherche-liste">
          {resultats.map((r, i) => (
            <li
              key={`${r.type}-${r.id}`}
              id={`${liste}-${i}`}
              role="option"
              aria-selected={i === actif}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => aller(r)}
            >
              <strong>{r.nom}</strong>
              <span className="sous">{[TYPES[r.type], r.detail].filter(Boolean).join(' · ')}</span>
            </li>
          ))}
          {resultats.length === 0 && <li className="sous">Aucun résultat.</li>}
        </ul>
      )}
    </div>
  );
}
