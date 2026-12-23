// Mise à jour du service worker : jamais pendant une séance.
// - au tout début du lancement, si une nouvelle version attend déjà, elle est appliquée ;
// - sinon, un bandeau « Nouvelle version » s'affiche ; elle s'installe quand on quitte
//   l'appli (rien ne se recharge sous le doigt), ou tout de suite d'un tap.

import { registerSW } from 'virtual:pwa-register';
import { routeur } from './router.svelte';
import { seanceEnCours } from './seance';
import { toasts } from './toast.svelte';

class EtatPwa {
  nouvelleVersion = $state(false);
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
      const auLancement = Date.now() - lancement < 1500 && !touche;
      if (auLancement && !(await seanceEnCours())) {
        await maj(true);
        return;
      }
      pwa.nouvelleVersion = true;
    },
    onOfflineReady() {
      toasts.afficher('Tout est téléchargé : l’appli marche sans réseau');
    },
    onRegisteredSW(url, reg) {
      if (!reg) return;
      // Vérifie régulièrement s'il existe une nouvelle version.
      // En arrière-plan les minuteries sont gelées : on vérifie aussi au retour dans l'appli.
      // Première installation coupée en route : le navigateur l'abandonne, on la relance (elle reprend où elle en était).
      const verifier = () => void (reg.active || reg.waiting || reg.installing ? reg.update() : navigator.serviceWorker.register(url)).catch(() => {});
      window.addEventListener('online', verifier);
      setInterval(verifier, 60 * 60 * 1000);
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && verifier());
    },
  });
  pwa.definir(maj);
  document.addEventListener('visibilitychange', () => {
    // En arrière-plan, hors séance et sans formulaire ouvert : le bon moment.
    const saisie = routeur.page === 'exercice' || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '');
    if (document.hidden && pwa.nouvelleVersion && !saisie) void pwa.appliquer();
  });
}
