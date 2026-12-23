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
import { sortirMeilleureCopie } from './lib/copies';
import { ecranDeSecours, ecrire, signalerEchec, surveillerErreurs } from './lib/secours';
import { surveillerEcran } from './lib/ecran';
import { cloreOubliee } from './lib/oubli';
import { initialiserPwa } from './lib/pwa.svelte';
import { nettoyerVides, seanceEnCours } from './lib/seance';
import { aller } from './lib/router.svelte';

// Polices lues tout de suite, en même temps que la base : sinon le premier affichage se fait avec une
// police plus large et tout bouge quand la bonne arrive. Jamais plus d'une demi-seconde d'attente.
const polices = Promise.race([
  Promise.all([500, 600, 700, 800].map((g) => document.fonts.load(`${g} 1em "Saira Extra Condensed"`))),
  new Promise((ok) => setTimeout(ok, 500)),
]).catch(() => {});

async function reprendreSeance() {
  ui.reposPlein = !!minuteur.etat;
  if (location.hash !== '' && location.hash !== '#' && location.hash !== '#/') return;
  const enCours = await seanceEnCours();
  if (enCours) aller(`/seance/${enCours.id}`, true);
}

async function demarrer() {
  surveillerErreurs();
  try {
    // Une base qui ne répond jamais ne doit pas laisser l'écran vide.
    await Promise.race([ecrire(initialiserBase), new Promise((_, non) => setTimeout(() => non(new Error('La base ne répond pas')), 8000))]);
    // Thème (sombre par défaut).
    await appliquerTheme();
  } catch (e) {
    console.error('Base impossible à ouvrir', e);
    ecranDeSecours(sortirMeilleureCopie);
    return;
  }

  // Stockage persistant : évite l'effacement par le navigateur. Redemandé tant qu'il n'est pas accordé.
  void (async () => {
    if (!(await navigator.storage?.persisted?.())) await navigator.storage?.persist?.();
  })().catch(() => {});

  // Rien de ce qui suit n'est indispensable : un échec (stockage plein) ne doit pas laisser l'écran vide.
  // - une séance laissée ouverte depuis des heures est close à l'heure de sa dernière série ;
  // - réouverture pendant un repos : il revient en plein écran (rien ne cache « Valider ») ;
  // - une séance en cours est rouverte directement.
  for (const etape of [nettoyerVides, cloreOubliee, () => minuteur.restaurer(), reprendreSeance]) {
    try {
      await etape();
    } catch (e) {
      signalerEchec(e, 'Quelque chose n’a pas pu être enregistré. Le téléphone est peut-être plein.');
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void cloreOubliee().catch((e) => signalerEchec(e));
  });
  surveillerEcran();
  await polices;
  mount(App, { target: document.getElementById('app')! });
  initialiserPwa();
}

void demarrer();

// Exposé pour le débogage depuis la console.
(window as unknown as { db: typeof db }).db = db;
