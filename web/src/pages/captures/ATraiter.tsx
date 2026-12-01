import { useState } from 'react';
import type { CaptureVue } from '../../../../src/crm/captures.js';
import { ETATS, TYPES } from './libelles.js';

export function ATraiter({
  captures,
  ouvrir,
}: {
  captures: CaptureVue[];
  ouvrir: (c: CaptureVue) => void;
}) {
  const [deplie, setDeplie] = useState(false);
  const n = captures.length;
  return (
    <div className="cap-liste">
      <button aria-expanded={deplie} disabled={!n} onClick={() => setDeplie((d) => !d)}>
        {n} capture{n > 1 ? 's' : ''} à traiter
      </button>
      {deplie && n > 0 && (
        <ul className="carte liste">
          {captures.map((c) => (
            <li key={c.id}>
              <button
                className="nu"
                aria-label={`Ouvrir : ${c.texte.slice(0, 60)}`}
                onClick={() => {
                  setDeplie(false);
                  ouvrir(c);
                }}
              >
                <span className="badge">{TYPES[c.type]}</span> {c.texte.slice(0, 80)}
              </button>
              {c.organisation && <span className="sous">{c.organisation.nom}</span>}
              {c.demande !== 'aucune' && <span className="sous">{ETATS[c.demande]}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
