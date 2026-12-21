// Pont entre liveQuery (Dexie) et les runes Svelte 5.
// Usage dans un composant :
//   const seance = live(() => { const id = props.id; return () => db.seances.get(id); }, undefined);
// La fabrique est relue dès qu'une valeur réactive qu'elle lit change ; la requête
// est relancée automatiquement quand les tables concernées changent en base.

import { liveQuery } from 'dexie';

export function live<T, I = T>(fabrique: () => () => T | Promise<T>, initial: I): { readonly valeur: T | I; readonly pret: boolean } {
  // $state.raw : les objets venant de Dexie ne doivent pas devenir des proxys Svelte,
  // sinon les réécrire en base échoue (IndexedDB ne sait pas cloner un Proxy).
  let valeur = $state.raw<T | I>(initial);
  let pret = $state(false);
  $effect(() => {
    const requete = fabrique();
    const abonnement = liveQuery(requete).subscribe({
      next: (v) => {
        valeur = v;
        pret = true;
      },
      error: (e) => console.error('Erreur de requête', e),
    });
    return () => abonnement.unsubscribe();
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
