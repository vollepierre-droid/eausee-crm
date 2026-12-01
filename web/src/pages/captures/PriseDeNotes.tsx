import type { CaptureVue } from '../../../../src/crm/captures.js';
import { useCompteRendu } from './useCompteRendu.js';
import { useCapture } from './useCapture.js';

function Zone({ initiale, rendezVousId }: { initiale: CaptureVue | null; rendezVousId: string }) {
  const c = useCapture(initiale, { type: 'compte_rendu', rendezVousId });
  return (
    <>
      <textarea
        aria-label="Prise de notes"
        rows={6}
        maxLength={20000}
        placeholder="Notes en vrac : elles seront reprises dans le compte rendu."
        value={c.texte}
        onChange={(e) => c.changer(e.target.value)}
        onBlur={() => void c.enregistrer()}
      />
      {c.avis && (
        <p className="bandeau" role="status">
          {c.avis}
        </p>
      )}
      {c.erreur && (
        <p className="bandeau erreur" role="alert">
          {c.erreur}
        </p>
      )}
    </>
  );
}

export function PriseDeNotes({ rendezVousId }: { rendezVousId: string }) {
  const lu = useCompteRendu(rendezVousId);
  return (
    <div className="cap-notes">
      <span className="surtitre">Prise de notes</span>
      {lu.pret ? (
        <Zone key={rendezVousId} initiale={lu.capture} rendezVousId={rendezVousId} />
      ) : (
        // Typing before the saved notes arrive would overwrite them.
        <textarea aria-label="Prise de notes" rows={6} disabled />
      )}
      {lu.erreur && (
        <p className="bandeau erreur" role="alert">
          {lu.erreur}
        </p>
      )}
    </div>
  );
}
