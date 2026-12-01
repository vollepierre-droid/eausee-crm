export const SECTIONS = [
  ['secretaire', 'Secrétaire de direction'],
  ['crm', 'CRM'],
] as const;
export type Section = (typeof SECTIONS)[number][0];

export function Barre({ courante }: { courante: Section }) {
  return (
    <>
      <div className="filet" />
      <header className="barre">
        <img src="/logo-couleur.png" alt="eausee" height={28} />
        <nav aria-label="Sections">
          {SECTIONS.map(([id, nom]) => (
            <a key={id} href={`#/${id}`} aria-current={id === courante ? 'page' : undefined}>
              {nom}
            </a>
          ))}
        </nav>
      </header>
    </>
  );
}
