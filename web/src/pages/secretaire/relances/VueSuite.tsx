import type { Suite } from '../../../../../src/relances/reglage.js';

export function VueSuite({
  suites,
  choisie,
  choisir,
  note,
  fige,
}: {
  suites: Suite[];
  choisie: number;
  choisir: (rang: number) => void;
  // True when validating also writes a note in HubSpot.
  note: boolean;
  // After a partial failure the follow-up already written cannot be swapped.
  fige: boolean;
}) {
  return (
    <>
      <p>
        <strong>Fait.</strong> Que faut-il planifier ensuite ?
      </p>
      <div className="seq-suites">
        {suites.map((s, i) => (
          <button
            key={s.libelle}
            aria-pressed={i === choisie}
            disabled={fige}
            onClick={() => choisir(i)}
          >
            {s.libelle}
          </button>
        ))}
      </div>
      {note && <p className="sous">Valider écrit la note « Appel : échange fait » dans HubSpot.</p>}
    </>
  );
}
