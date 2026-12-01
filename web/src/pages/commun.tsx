export function Chargement({ erreur }: { erreur: string | null }) {
  return erreur ? (
    <p className="bandeau erreur" role="alert">
      {erreur}
    </p>
  ) : (
    <p role="status">Chargement…</p>
  );
}

export function Titre({ surtitre, titre }: { surtitre: string; titre: string }) {
  return (
    <div>
      <div className="surtitre">{surtitre}</div>
      <h1>{titre}</h1>
    </div>
  );
}
