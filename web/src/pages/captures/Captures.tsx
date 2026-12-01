import { useEffect } from 'react';
import type { CaptureVue } from '../../../../src/crm/captures.js';
import { useDonnees } from '../../api.js';

// The captures waiting to be sorted, read again every few seconds and when `tour` changes.
export function useCaptures(tour: number) {
  const lecture = useDonnees<CaptureVue[]>('/api/captures');
  const { relire } = lecture;
  useEffect(() => {
    if (tour) relire();
  }, [tour, relire]);
  useEffect(() => {
    const minuteur = setInterval(relire, 10_000);
    return () => clearInterval(minuteur);
  }, [relire]);
  return lecture;
}
