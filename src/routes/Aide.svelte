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
    <ol class="lecture">
      <li>Ouvre cette page dans <strong>Safari</strong>.</li>
      <li>Touche le bouton <strong>Partager</strong> (carré avec une flèche vers le haut).</li>
      <li>Choisis <strong>Sur l’écran d’accueil</strong>, puis <strong>Ajouter</strong>.</li>
      <li>Ouvre l’appli « Muscu » depuis l’écran d’accueil.</li>
    </ol>
    <p class="lecture gris">Depuis iOS 18.4, l’écran reste allumé pendant la séance dans l’appli installée. L’iPhone ne vibre pas à la fin du repos : le son et le clignotement de l’écran prennent le relais.</p>
  </section>

  <section class={['carte', { suggere: android }]}>
    <h2>Android (Chrome)</h2>
    <ol class="lecture">
      <li>Ouvre cette page dans <strong>Chrome</strong>.</li>
      <li>Touche le menu <strong>⋮</strong> en haut à droite.</li>
      <li>Choisis <strong>Installer l’application</strong> (ou « Ajouter à l’écran d’accueil »).</li>
    </ol>
  </section>

  <section class="carte">
    <h2>Ordinateur</h2>
    <p class="lecture">Dans Chrome ou Edge, clique sur l’icône d’installation dans la barre d’adresse.</p>
  </section>

  <section class="carte">
    <h2>Bon à savoir</h2>
    <ul class="lecture">
      <li><strong>100 % hors-ligne</strong> : une fois ouverte une première fois, l’appli fonctionne sans réseau.</li>
      <li><strong>Chaque tap est enregistré</strong> immédiatement sur le téléphone. Si l’appli se ferme, la séance reprend où tu en étais.</li>
      <li><strong>Sauvegarde</strong> : fais une copie de tes données de temps en temps (Plus → Sauvegarde). Supprimer l’appli efface tout.</li>
      <li><strong>+ Échauffement</strong> ajoute une série d’échauffement, notée « É », avant la prochaine série : elle n’entre dans aucune statistique et le repos qui suit est court.</li>
      <li>Touche une série pour la modifier ; touche la valeur pour la saisir au clavier si besoin.</li>
      <li>Menu <strong>⋯</strong> d’un exercice : <strong>Remplacer</strong> (machine prise), <strong>Superset avec…</strong> (enchaîner sans repos), réordonner, régler le repos, retirer.</li>
      <li><strong>Max estimé</strong> : la charge que tu pourrais soulever une seule fois, calculée à partir d’une série de 1 à 10 reps (formule d’Epley).</li>
      <li><strong>Historique</strong> : balaie une séance vers la gauche pour la supprimer.</li>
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
    border-left: 4px solid var(--accent);
    margin-left: -12px;
    padding-left: 8px;
  }
</style>
