// Pont entre liveQuery (Dexie) et les runes Svelte 5.
// Usage dans un composant :
//   const seance = live(() => { const id = props.id; return () => db.seances.get(id); }, undefined);
// La fabrique est relue dès qu'une valeur réactive qu'elle lit change ; la requête
// est relancée automatiquement quand les tables concernées changent en base.

import { liveQuery, type Subscription } from 'dexie';
import { connexionPerdue, rouvrirBase, signalerEchec } from './secours';

export function live<T, I = T>(fabrique: () => () => T | Promise<T>, initial: I): { readonly valeur: T | I; readonly pret: boolean } {
  // $state.raw : les objets venant de Dexie ne doivent pas devenir des proxys Svelte,
  // sinon les réécrire en base échoue (IndexedDB ne sait pas cloner un Proxy).
  let valeur = $state.raw<T | I>(initial);
  let pret = $state(false);
  $effect(() => {
    const requete = fabrique();
    let abonnement: Subscription | undefined;
    let reprise: ReturnType<typeof setTimeout> | undefined;
    let essais = 0;
    // Une requête en erreur (connexion perdue) s'arrête : on la relance, sinon l'écran resterait figé.
    const abonner = () => {
      abonnement = liveQuery(requete).subscribe({
        next: (v) => {
          valeur = v;
          pret = true;
          essais = 0;
        },
        error: (e) => {
          console.error('Erreur de requête', e);
          if (essais++ >= 4) return signalerEchec(e, 'Lecture impossible. Ferme l’appli et rouvre-la.');
          if (connexionPerdue(e)) void rouvrirBase().catch(() => {});
          reprise = setTimeout(abonner, 400 * essais);
        },
      });
    };
    abonner();
    return () => {
      clearTimeout(reprise);
      abonnement?.unsubscribe();
    };
  });
  return {
    get valeur() {
      return valeur;
    },
    get pret() {
      return pret;
    },
  };
}
