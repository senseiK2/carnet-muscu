<script lang="ts">
  import { routeur } from '../lib/router.svelte';
  import { ui } from '../lib/ui.svelte';

  const ONGLETS = [
    { chemin: '', libelle: 'Séance', pages: ['', 'seance', 'resume'] },
    { chemin: 'historique', libelle: 'Historique', pages: ['historique'] },
    { chemin: 'progression', libelle: 'Progrès', pages: ['progression'] },
    { chemin: 'plus', libelle: 'Plus', pages: ['plus', 'corps', 'modeles', 'modele', 'exercices', 'exercice', 'donnees', 'reglages', 'aide'] },
  ];
</script>

{#if !ui.pleinEcran}
<nav class="nav" aria-label="Navigation principale">
  {#each ONGLETS as o (o.chemin)}
    <a class={{ actif: o.pages.includes(routeur.page) }} href={'#/' + o.chemin} aria-current={o.pages.includes(routeur.page) ? 'page' : undefined}>
      <span>{o.libelle}</span>
    </a>
  {/each}
</nav>
{/if}

<style>
  .nav {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 30;
    display: flex;
    background: var(--fond-2);
    border-top: 1px solid var(--bord);
    padding: 0 var(--droite) var(--bas) var(--gauche);
  }
  a {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: var(--nav);
    color: var(--gris);
    text-decoration: none;
    font-family: var(--police-titre);
    font-size: 1.35rem;
    font-weight: 600;
  }
  a.actif {
    color: var(--accent);
  }
</style>
