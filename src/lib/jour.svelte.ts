// Le jour courant, partagé : l'appli peut rester ouverte plusieurs jours sur un
// iPhone. Il est revu au retour dans l'appli et chaque minute.

import { dateLocale } from './dates';

class Jour {
  valeur = $state(dateLocale());

  revoir() {
    const d = dateLocale();
    if (d !== this.valeur) this.valeur = d;
  }
}

export const jour = new Jour();

document.addEventListener('visibilitychange', () => jour.revoir());
setInterval(() => jour.revoir(), 60_000);
