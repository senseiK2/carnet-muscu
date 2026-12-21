<script lang="ts">
  import { aller } from '../lib/router.svelte';
  import Icone from '../components/Icone.svelte';

  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  const installee = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
</script>

<div class="page">
  <header class="entete">
    <button class="btn icone discret" aria-label="Retour" onclick={() => aller('/plus')}><Icone nom="retour" /></button>
    <h1>Installer l’appli</h1>
  </header>

  {#if installee}
    <div class="bandeau"><strong>✓ L’appli est installée.</strong> Elle fonctionne entièrement hors-ligne.</div>
  {/if}

  <section class={['carte', { suggere: ios }]}>
    <h2>iPhone (Safari)</h2>
    <ol>
      <li>Ouvrez cette page dans <strong>Safari</strong>.</li>
      <li>Touchez le bouton <strong>Partager</strong> (carré avec une flèche vers le haut).</li>
      <li>Choisissez <strong>Sur l’écran d’accueil</strong>, puis <strong>Ajouter</strong>.</li>
      <li>Lancez « Muscu » depuis l’écran d’accueil.</li>
    </ol>
    <p class="petit gris">Depuis iOS 18.4, l’écran reste allumé pendant la séance dans l’appli installée. L’iPhone ne vibre pas à la fin du repos : le son et le clignotement de l’écran prennent le relais.</p>
  </section>

  <section class={['carte', { suggere: android }]}>
    <h2>Android (Chrome)</h2>
    <ol>
      <li>Ouvrez cette page dans <strong>Chrome</strong>.</li>
      <li>Touchez le menu <strong>⋮</strong> en haut à droite.</li>
      <li>Choisissez <strong>Installer l’application</strong> (ou « Ajouter à l’écran d’accueil »).</li>
    </ol>
  </section>

  <section class="carte">
    <h2>Ordinateur</h2>
    <p>Dans Chrome ou Edge, cliquez sur l’icône d’installation dans la barre d’adresse.</p>
  </section>

  <section class="carte">
    <h2>Bon à savoir</h2>
    <ul>
      <li><strong>100 % hors-ligne</strong> : une fois ouverte une première fois, l’appli fonctionne sans réseau.</li>
      <li><strong>Chaque tap est enregistré</strong> immédiatement sur le téléphone. Si l’appli se ferme, la séance reprend où vous en étiez.</li>
      <li><strong>Sauvegarde</strong> : exportez régulièrement (Plus → Export / import). Supprimer l’appli ou les données du navigateur efface tout.</li>
      <li><strong>Échauff.</strong> (dans le panneau de la série) marque une série d’échauffement, notée « É » : elle n’entre dans aucune statistique et le repos qui suit est court.</li>
      <li>Touchez une série pour la modifier ; touchez la valeur pour la saisir au clavier si besoin.</li>
      <li>Menu <strong>⋯</strong> d’un exercice : <strong>Remplacer</strong> (machine prise), réordonner, régler le repos, retirer.</li>
      <li><strong>Max estimé</strong> : la charge que vous pourriez soulever une seule fois, calculée à partir d’une série de 1 à 10 reps (formule d’Epley).</li>
      <li><strong>Historique</strong> : balayez une séance vers la gauche pour la supprimer.</li>
    </ul>
  </section>
</div>

<style>
  h2 {
    margin-bottom: 6px;
  }
  ol,
  ul {
    margin: 0;
    padding-left: 20px;
  }
  li {
    margin: 6px 0;
  }
  .suggere {
    border-color: var(--accent);
  }
</style>
