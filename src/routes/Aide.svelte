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
    <h1>Aide</h1>
  </header>

  {#if installee}
    <div class="bandeau"><strong>✓ L’appli est installée.</strong> Elle fonctionne entièrement hors-ligne.</div>
  {/if}

  <!-- Déjà installée : le mode d'emploi d'abord. -->
  {#if installee}
    {@render emploi()}
    {@render installer()}
  {:else}
    {@render installer()}
    {@render emploi()}
  {/if}
</div>

{#snippet installer()}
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
{/snippet}

{#snippet emploi()}
  <section class="carte">
    <h2>Mode d’emploi</h2>
    <ul class="lecture">
      <li><strong>100 % hors-ligne</strong> : une fois ouverte une première fois, l’appli fonctionne sans réseau.</li>
      <li><strong>Chaque tap est enregistré</strong> immédiatement sur le téléphone. Si l’appli se ferme, la séance reprend où tu en étais.</li>
      <li><strong>Sauvegarde</strong> : fais une copie de tes données de temps en temps (Plus → Sauvegarde). Supprimer l’appli efface tout.</li>
      <li><strong>+ Échauffement</strong> pose la montée en charge avant ta première série : un à trois paliers, selon la charge. Ces séries, notées « É », n’entrent dans aucune statistique.</li>
      <li>Pendant le repos, la série que tu viens de faire reste modifiable : <strong>Échec</strong> si tu es allé au bout, <strong>Dégressive</strong> pour enchaîner plus léger sans repos, <strong>Annuler</strong> si tu t’es trompé.</li>
      <li><strong>Dégressive</strong> (notée « D ») : ses kilos comptent, mais elle ne fait pas une série de plus et ne bat pas de record.</li>
      <li>Une barre ratée se note avec <strong>0 rep</strong>.</li>
      <li>Touche une série pour la modifier ; touche la valeur pour la saisir au clavier.</li>
      <li>Touche le <strong>nom d’un exercice</strong> pour voir les photos, la consigne, tes dernières séances et écrire une note.</li>
      <li>Menu <strong>⋯</strong> d’un exercice : <strong>Remplacer</strong> (machine prise), <strong>Superset avec…</strong> (enchaîner sans repos), <strong>Je m’arrête là</strong>, réordonner, régler le repos.</li>
      <li><strong>Conseils de charge</strong> : un cran de plus quand toutes tes séries ont atteint les reps visées, un retour à ta vraie charge après une semaine légère, une reprise plus douce après une pause. L’appli propose, rien ne change sans toi.</li>
      <li><strong>Max estimé</strong> : sert à comparer tes séries entre elles, à partir de celles de 1 à 10 reps (formule de Brzycki). Ce n’est pas une charge à tenter.</li>
      <li><strong>Historique</strong> : balaie une séance vers la gauche pour la supprimer.</li>
    </ul>
  </section>
{/snippet}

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
