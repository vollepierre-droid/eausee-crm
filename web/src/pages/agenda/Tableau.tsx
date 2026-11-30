import { useState } from 'react';
import type { Semaine } from '../../../../src/crm/agenda.js';
import { date, ou } from '../../format.js';
import { TYPES, type Gestes } from './commun.js';

const FILTRES = ['À faire', 'En retard', 'Appel', 'Mail', 'Tâche', 'Faites'] as const;

export function Tableau({ data, gestes }: { data: Semaine; gestes: Gestes }) {
  const [filtre, setFiltre] = useState<(typeof FILTRES)[number]>('À faire');
  const retards = new Set(data.enRetard.map((t) => t.id));
  const lignes = [...data.enRetard, ...data.taches].filter((t) =>
    filtre === 'Faites'
      ? t.fait
      : !t.fait &&
        (filtre === 'À faire' ||
          (filtre === 'En retard' ? retards.has(t.id) : TYPES[t.type] === filtre)),
  );
  return (
    <>
      <div className="ligne" role="group" aria-label="Filtres">
        {FILTRES.map((f) => (
          <button key={f} aria-pressed={filtre === f} onClick={() => setFiltre(f)}>
            {f}
          </button>
        ))}
      </div>
      <div className="carte tableau">
        <table>
          <thead>
            <tr>
              <th>Sujet</th>
              <th>Type</th>
              <th>Contact · organisation</th>
              <th>Échéance</th>
            </tr>
          </thead>
          <tbody>
            {lignes.map((t) => (
              <tr key={t.id}>
                <td>
                  <label className="verrou">
                    <input
                      type="checkbox"
                      aria-label={`Marquer faite : ${t.titre}`}
                      checked={t.fait}
                      disabled={t.fait}
                      onChange={() => gestes.fait(t)}
                    />
                    {t.titre}
                  </label>
                </td>
                <td>{TYPES[t.type]}</td>
                <td>{ou([t.contact?.nom, t.organisation?.nom].filter(Boolean).join(' · '))}</td>
                <td className={retards.has(t.id) ? 'retard' : undefined}>{date(t.echeance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
