import '@fontsource/saira-extra-condensed/latin-500.css';
import '@fontsource/saira-extra-condensed/latin-600.css';
import '@fontsource/saira-extra-condensed/latin-700.css';
import '@fontsource/saira-extra-condensed/latin-800.css';
import './app.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { db, initialiserBase } from './lib/db';
import { ui } from './lib/ui.svelte';
import { minuteur } from './lib/minuteur.svelte';
import { appliquerTheme } from './lib/reglages';
import { ecranDeSecours, ecrire, surveillerErreurs } from './lib/secours';
import { surveillerEcran } from './lib/ecran';
import { cloreOubliee } from './lib/oubli';
import { initialiserPwa } from './lib/pwa.svelte';
import { seanceEnCours } from './lib/seance';
import { aller } from './lib/router.svelte';

async function demarrer() {
  surveillerErreurs();
  try {
    await ecrire(initialiserBase);
    // Thème (sombre par défaut).
    await appliquerTheme();
  } catch (e) {
    console.error('Base impossible à ouvrir', e);
    ecranDeSecours();
    return;
  }

  // Stockage persistant : évite l'effacement par le navigateur. Redemandé tant qu'il n'est pas accordé.
  void (async () => {
    if (!(await navigator.storage?.persisted?.())) await navigator.storage?.persist?.();
  })().catch(() => {});

  // Une séance laissée ouverte depuis des heures est close à l'heure de sa dernière série.
  await cloreOubliee();
  await minuteur.restaurer();
  // Réouverture pendant un repos : il revient en plein écran (rien ne cache « Valider »).
  ui.reposPlein = !!minuteur.etat;
  // Lancement de l'appli avec une séance en cours : on la rouvre directement.
  if (location.hash === '' || location.hash === '#' || location.hash === '#/') {
    const enCours = await seanceEnCours();
    if (enCours) aller(`/seance/${enCours.id}`, true);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void cloreOubliee();
  });
  surveillerEcran();
  mount(App, { target: document.getElementById('app')! });
  initialiserPwa();
}

void demarrer();

// Exposé pour le débogage depuis la console.
(window as unknown as { db: typeof db }).db = db;
