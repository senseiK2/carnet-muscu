<script lang="ts">
  import { minuteur } from '../lib/minuteur.svelte';
  import { formatChrono } from '../lib/dates';
</script>

{#if minuteur.termine}
  <div class="flash" aria-hidden="true"></div>
{/if}

{#if minuteur.etat}
  <div class="barre" role="timer" aria-label="Repos restant">
    <div class="progres" style:transform={`scaleX(${minuteur.progression})`}></div>
    <div class="contenu">
      <div class="flex1">
        <div class="petit gris">Repos</div>
        <div class="temps chiffres">{formatChrono(minuteur.restantSec)}</div>
      </div>
      <button class="btn" onclick={() => minuteur.ajouter(15)}>+15 s</button>
      <button class="btn" onclick={() => minuteur.passer()}>Passer</button>
    </div>
  </div>
{:else if minuteur.termine}
  <div class="barre fini">
    <div class="contenu"><div class="temps">Repos terminé — c’est parti !</div></div>
  </div>
{/if}

<style>
  .barre {
    position: fixed;
    left: 8px;
    right: 8px;
    bottom: calc(var(--nav) + var(--bas) + 8px);
    z-index: 40;
    border-radius: 16px;
    background: var(--carte-2);
    border: 1px solid var(--bleu);
    overflow: hidden;
    box-shadow: 0 8px 24px rgb(0 0 0 / 0.4);
    max-width: 704px;
    margin: 0 auto;
  }
  .barre.fini {
    border-color: var(--accent);
  }
  .progres {
    position: absolute;
    inset: 0;
    background: color-mix(in srgb, var(--bleu) 22%, transparent);
    transform-origin: left;
  }
  .contenu {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 8px 8px 16px;
    min-height: 68px;
  }
  .temps {
    font-size: 1.7rem;
    font-weight: 800;
    line-height: 1.1;
  }
  .fini .temps {
    font-size: 1.15rem;
    color: var(--accent);
  }
  .flash {
    position: fixed;
    inset: 0;
    z-index: 55;
    pointer-events: none;
    animation: clignote 0.5s ease-in-out 5;
  }
  @keyframes clignote {
    0%,
    100% {
      background: transparent;
    }
    50% {
      background: color-mix(in srgb, var(--accent) 45%, transparent);
    }
  }
</style>
