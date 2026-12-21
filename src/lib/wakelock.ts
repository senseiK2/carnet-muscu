// Garde l'écran allumé pendant la séance (Screen Wake Lock API), et ré-acquiert
// le verrou au retour au premier plan (il est relâché automatiquement en arrière-plan).

let verrou: WakeLockSentinel | null = null;
let actif = false;

async function acquerir() {
  if (!actif || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  try {
    verrou = await navigator.wakeLock.request('screen');
    verrou.addEventListener('release', () => (verrou = null));
  } catch {
    /* refusé (batterie faible, navigateur non compatible…) */
  }
}

function surVisibilite() {
  if (document.visibilityState === 'visible' && !verrou) void acquerir();
}

export function activerEcranAllume(): () => void {
  actif = true;
  void acquerir();
  document.addEventListener('visibilitychange', surVisibilite);
  return () => {
    actif = false;
    document.removeEventListener('visibilitychange', surVisibilite);
    void verrou?.release().catch(() => {});
    verrou = null;
  };
}
