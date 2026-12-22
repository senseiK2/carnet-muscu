// Mise à jour du service worker : jamais pendant une séance.
// - au lancement, si une nouvelle version attend et qu'aucune séance n'est en
//   cours, elle est appliquée tout de suite (avant toute saisie) ;
// - sinon, un bandeau « Nouvelle version » s'affiche ; elle sera appliquée au
//   prochain lancement (ou maintenant d'un tap, hors séance).

import { registerSW } from 'virtual:pwa-register';
import { seanceEnCours } from './seance';

class EtatPwa {
  nouvelleVersion = $state(false);
  horsLignePret = $state(false);
  private maj: ((recharger?: boolean) => Promise<void>) | undefined;

  async appliquer() {
    if (await seanceEnCours()) return false;
    await this.maj?.(true);
    // Tout premier lancement : la page n'est pas encore pilotée par le service worker,
    // rien ne la recharge toute seule. On le fait nous-mêmes.
    setTimeout(() => location.reload(), 1500);
    return true;
  }

  definir(maj: (recharger?: boolean) => Promise<void>) {
    this.maj = maj;
  }
}

export const pwa = new EtatPwa();

export function initialiserPwa() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  const lancement = Date.now();
  // Recharger d'office seulement si rien n'a encore été touché.
  let touche = false;
  window.addEventListener('pointerdown', () => (touche = true), { once: true });
  const maj = registerSW({
    immediate: true,
    async onNeedRefresh() {
      const auLancement = Date.now() - lancement < 5000 && !touche;
      if (auLancement && !(await seanceEnCours())) {
        await maj(true);
        return;
      }
      pwa.nouvelleVersion = true;
    },
    onOfflineReady() {
      pwa.horsLignePret = true;
    },
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      // Vérifie régulièrement s'il existe une nouvelle version.
      // En arrière-plan les minuteries sont gelées : on vérifie aussi au retour dans l'appli.
      const verifier = () => void reg.update().catch(() => {});
      setInterval(verifier, 60 * 60 * 1000);
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && verifier());
    },
  });
  pwa.definir(maj);
}
