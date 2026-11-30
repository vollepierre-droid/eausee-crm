import type { DragEvent } from 'react';
import type { TacheVue } from '../../../../src/crm/taches.js';

export const TYPES = { appel: 'Appel', email: 'Mail', tache: 'Tâche' } as const;
const MIME = 'text/plain';

export type Gestes = {
  fait(t: TacheVue): void;
  deplacer(id: string, jour: string): void;
};

export const prendre = (t: TacheVue) => (e: DragEvent) => e.dataTransfer.setData(MIME, t.id);
export const zone = (jour: string, g: Gestes) => ({
  onDragOver: (e: DragEvent) => e.preventDefault(),
  onDrop: (e: DragEvent) => {
    e.preventDefault();
    const id = e.dataTransfer.getData(MIME);
    if (id) g.deplacer(id, jour);
  },
});
