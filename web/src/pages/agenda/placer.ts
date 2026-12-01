export type Place = { colonne: number; colonnes: number };

// Items that overlap share the width of their day.
export function placer(items: { cle: string; debut: number; fin: number }[]): Map<string, Place> {
  const tries = [...items].sort((a, b) => a.debut - b.debut || b.fin - a.fin);
  const places = new Map<string, Place>();
  let groupe: string[] = [];
  let colonnes: number[] = [];
  let finGroupe = -1;
  const clore = () => {
    for (const cle of groupe) places.get(cle)!.colonnes = colonnes.length;
    groupe = [];
    colonnes = [];
  };
  for (const i of tries) {
    if (i.debut >= finGroupe) clore();
    let colonne = colonnes.findIndex((f) => f <= i.debut);
    if (colonne === -1) colonne = colonnes.push(i.fin) - 1;
    else colonnes[colonne] = i.fin;
    places.set(i.cle, { colonne, colonnes: 1 });
    groupe.push(i.cle);
    finGroupe = Math.max(finGroupe, i.fin);
  }
  clore();
  return places;
}
