// Séance laissée ouverte (on oublie « Terminer », on ferme l'appli) : à la réouverture,
// elle est close à l'heure de sa dernière série. Sans cela, la séance d'après s'y ajouterait.

import { cloreSiOubliee, rouvrirSeance } from './seance';
import { formatDateCourte } from './dates';
import { minuteur } from './minuteur.svelte';
import { aller, routeur } from './router.svelte';
import { toasts } from './toast.svelte';

export async function cloreOubliee() {
  const o = await cloreSiOubliee();
  if (!o) return;
  await minuteur.passer();
  const { seance, brouillon, gardee } = o;
  if (routeur.page === 'seance' && routeur.param === String(seance.id)) aller('/', true);
  if (!gardee) return;
  toasts.afficher(`Séance du ${formatDateCourte(seance.date)} terminée : tu l’avais laissée ouverte`, {
    action: {
      libelle: 'Reprendre',
      faire: async () => {
        await rouvrirSeance(seance, brouillon);
        aller(`/seance/${seance.id}`);
      },
    },
    duree: 10_000,
  });
}
