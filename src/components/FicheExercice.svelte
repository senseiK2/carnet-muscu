<script lang="ts">
  // « Comment on le fait ? » : la photo en grand et les muscles, sans quitter l'écran.
  import type { Exercice } from '../lib/types';
  import Vignette from './Vignette.svelte';

  let { exercice, onfermer }: { exercice: Exercice; onfermer: () => void } = $props();
  const liste = (l: string[]) => l.join(', ').toLowerCase();
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && onfermer()} />
<div class="fond" role="presentation" onclick={onfermer}></div>
<div class="fiche-exo" role="dialog" aria-modal="true" aria-labelledby="titre-fiche">
  <h2 id="titre-fiche">{exercice.nom}</h2>
  {#if exercice.photo || exercice.image}
    <Vignette {exercice} grand />
  {:else}
    <p class="gris">Pas de photo. Tu peux en ajouter une dans Plus, Exercices.</p>
  {/if}
  <dl>
    {#if exercice.musclesPrincipaux.length}<div><dt>Travaille</dt><dd>{liste(exercice.musclesPrincipaux)}</dd></div>{/if}
    {#if exercice.musclesSecondaires.length}<div><dt>Un peu aussi</dt><dd>{liste(exercice.musclesSecondaires)}</dd></div>{/if}
    <div><dt>Matériel</dt><dd>{exercice.materiel.toLowerCase()}</dd></div>
  </dl>
  <button class="btn bloc grand" onclick={onfermer}>Fermer</button>
</div>

<style>
  .fond {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: rgb(0 0 0 / 0.5);
  }
  .fiche-exo {
    position: fixed;
    inset: auto 0 0;
    z-index: 61;
    max-width: 720px;
    max-height: calc(100dvh - var(--haut) - 12px);
    overflow-y: auto;
    margin: 0 auto;
    padding: 18px calc(var(--droite) + 16px) calc(var(--bas) + 16px) calc(var(--gauche) + 16px);
    border-radius: var(--rayon) var(--rayon) 0 0;
    background: var(--carte);
  }
  h2 {
    margin-bottom: 12px;
    font-size: 2rem;
    line-height: 1.05;
  }
  dl {
    margin: 10px 0 16px;
  }
  dl div {
    display: flex;
    gap: 12px;
    padding: 5px 0;
  }
  dt {
    flex: none;
    width: 92px;
    color: var(--gris);
  }
  dd {
    margin: 0;
    font-weight: 600;
  }
</style>
