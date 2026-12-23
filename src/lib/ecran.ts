// Barre du bas qui remonte, sur iPhone (iOS 26 et suivants), dans une appli installée : quand la
// page devient plus courte que l'écran, ou au retour dans l'appli, iOS calcule une hauteur trop
// petite et tout ce qui est fixé en bas flotte trop haut, jusqu'au premier défilement.
// On évite les pages trop courtes (voir app.css) et on provoque nous-mêmes ce défilement.

const installee = () =>
  (navigator as Navigator & { standalone?: boolean }).standalone === true || !!window.matchMedia?.('(display-mode: standalone)').matches;
const ios = () => /iPhone|iPod|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Hauteur attendue : tout l'écran, dans le sens où le téléphone est tenu. */
function hauteurAttendue(): number {
  const { width, height } = window.screen;
  return window.innerWidth > window.innerHeight ? Math.min(width, height) : Math.max(width, height);
}

let essai: ReturnType<typeof setTimeout> | undefined;

/** Un défilement d'un pixel, aller et retour : invisible, il oblige iOS à replacer ce qui est fixe. */
function pousser() {
  const y = window.scrollY;
  window.scrollTo(0, y + 1);
  requestAnimationFrame(() => {
    if (Math.abs(window.scrollY - y) <= 1) window.scrollTo(0, y);
  });
}

/** Après un changement d'écran ou un retour dans l'appli : la barre du bas doit être à sa place. */
export function stabiliserEcran() {
  if (!ios() || !installee()) return;
  clearTimeout(essai);
  let n = 0;
  const verifier = () => {
    // Pendant une saisie, on ne touche pas au défilement.
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '')) return;
    pousser();
    // Encore trop court : iOS n'a pas recalculé, on réessaie un peu plus tard (cinq fois au plus).
    if (++n < 5 && (n < 2 || hauteurAttendue() - window.innerHeight > 2)) essai = setTimeout(verifier, 120 * n);
  };
  requestAnimationFrame(verifier);
}

export function surveillerEcran() {
  if (!ios() || !installee()) return;
  document.documentElement.classList.add('installee');
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && stabiliserEcran());
  window.addEventListener('pageshow', stabiliserEcran);
}
