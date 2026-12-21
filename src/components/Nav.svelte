<script lang="ts">
  import Icone from './Icone.svelte';
  import { routeur } from '../lib/router.svelte';
  import { ui } from '../lib/ui.svelte';

  const ONGLETS = [
    { chemin: '', libelle: 'Accueil', icone: 'accueil', pages: ['', 'seance', 'resume'] },
    { chemin: 'historique', libelle: 'Historique', icone: 'historique', pages: ['historique'] },
    { chemin: 'progression', libelle: 'Progrès', icone: 'progression', pages: ['progression'] },
    { chemin: 'corps', libelle: 'Corps', icone: 'corps', pages: ['corps'] },
    { chemin: 'plus', libelle: 'Plus', icone: 'menu', pages: ['plus', 'modeles', 'modele', 'exercices', 'exercice', 'donnees', 'reglages', 'aide'] },
  ];
</script>

{#if !ui.pleinEcran}
<nav class="nav" aria-label="Navigation principale">
  {#each ONGLETS as o (o.chemin)}
    <a class={{ actif: o.pages.includes(routeur.page) }} href={'#/' + o.chemin} aria-current={o.pages.includes(routeur.page) ? 'page' : undefined}>
      <Icone nom={o.icone} />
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
    background: color-mix(in srgb, var(--fond-2) 94%, transparent);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    border-top: 1px solid var(--bord);
    padding: 0 var(--droite) var(--bas) var(--gauche);
  }
  a {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    height: var(--nav);
    color: var(--gris);
    text-decoration: none;
    font-size: 0.78rem;
    font-weight: 700;
  }
  a.actif {
    color: var(--accent);
  }
</style>
