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
import { lireReglage, ecrireReglage } from './lib/reglages';
import { initialiserPwa } from './lib/pwa.svelte';
import { seanceEnCours } from './lib/seance';
import { aller } from './lib/router.svelte';

async function demarrer() {
  try {
    await initialiserBase();
  } catch (e) {
    console.error('Initialisation de la base impossible', e);
  }
  // Thème (sombre par défaut).
  const theme = await lireReglage<string>('theme', 'sombre');
  document.documentElement.classList.toggle('clair', theme === 'clair');

  // Premier lancement : demander un stockage persistant (évite l'effacement par le navigateur).
  if (!(await lireReglage<boolean>('persistDemande', false))) {
    try {
      const ok = await navigator.storage?.persist?.();
      await ecrireReglage('persistAccorde', ok ?? false);
    } catch {
      /* non pris en charge */
    }
    await ecrireReglage('persistDemande', true);
  }
  await minuteur.restaurer();
  // Réouverture pendant un repos : il revient en plein écran (rien ne cache « Valider »).
  ui.reposPlein = !!minuteur.etat;
  // Lancement de l'appli avec une séance en cours : on la rouvre directement.
  if (location.hash === '' || location.hash === '#' || location.hash === '#/') {
    const enCours = await seanceEnCours();
    if (enCours) aller(`/seance/${enCours.id}`, true);
  }
  mount(App, { target: document.getElementById('app')! });
  initialiserPwa();
}

void demarrer();

// Exposé pour le débogage depuis la console.
(window as unknown as { db: typeof db }).db = db;
