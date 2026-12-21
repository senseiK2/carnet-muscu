<script lang="ts">
  import { minuteur } from '../lib/minuteur.svelte';
  import { formatChrono } from '../lib/dates';
  import { ui } from '../lib/ui.svelte';

  function allerEnsuite() {
    ui.reposPlein = false;
    const c = ui.ensuite?.cible;
    if (c) setTimeout(() => document.getElementById(c)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
  }

  // Fin du repos (ou « Passer ») : on quitte le plein écran.
  $effect(() => {
    if (!minuteur.etat) ui.reposPlein = false;
  });

  // Plein écran seulement pendant une séance en direct.
  const plein = $derived(!!minuteur.etat && ui.reposPlein && ui.pleinEcran);

  // À la fermeture du plein écran, l'heure est notée : l'écran de séance
  // ignore les taps des 400 ms suivantes (double tap sur « Voir la séance »).
  let etaitPlein = false;
  $effect(() => {
    if (etaitPlein && !plein) ui.reposFermeA = Date.now();
    etaitPlein = plein;
  });

  // Retour dans l'appli pendant un repos : plein écran à nouveau.
  function visibilite() {
    if (document.visibilityState === 'visible' && minuteur.etat) ui.reposPlein = true;
  }

  // Anneau de progression.
  const RAYON = 46;
  const CIRCONFERENCE = 2 * Math.PI * RAYON;
</script>

<svelte:document onvisibilitychange={visibilite} />

{#if plein && minuteur.etat}
  <div class="ecran-repos" role="timer" aria-label="Repos restant">
    <div class="haut">
      <span class="gris">Repos</span>
      <button class="btn discret" onclick={() => (ui.reposPlein = false)}>Voir la séance</button>
    </div>
    <div class="anneau">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r={RAYON} class="piste" />
        <circle
          cx="50"
          cy="50"
          r={RAYON}
          class="arc"
          stroke-dasharray={CIRCONFERENCE}
          stroke-dashoffset={CIRCONFERENCE * minuteur.progression}
        />
      </svg>
      <div class="grand-temps chiffres">{formatChrono(minuteur.restantSec)}</div>
    </div>
    <div class="reglages-repos">
      <button class="btn" aria-label="Retirer 15 secondes" onclick={() => minuteur.ajouter(-15)}>−15 s</button>
      <button class="btn" aria-label="Ajouter 15 secondes" onclick={() => minuteur.ajouter(15)}>+15 s</button>
    </div>
    {#if ui.ensuite}
      <button class="carte suivant" onclick={allerEnsuite}>
        <span class="petit gris">Ensuite</span>
        <span class="gras">{ui.ensuite.texte}</span>
      </button>
    {/if}
    {#if !ui.ensuite && ui.terminer}
      <button class="btn primaire bloc grand" onclick={() => ui.terminer?.()}>Terminer la séance</button>
    {/if}
    <button class="btn bloc grand" onclick={() => minuteur.passer()}>Passer le repos</button>
  </div>
{/if}

{#if minuteur.termine}
  <div class="flash" aria-hidden="true"></div>
{/if}

{#if minuteur.etat && !plein}
  <div class={['barre', { plein: ui.pleinEcran }]} role="timer" aria-label="Repos restant">
    <div class="progres" style:transform={`scaleX(${minuteur.progression})`}></div>
    <div class="contenu">
      <button class="flex1 gauche" aria-label="Afficher le repos en plein écran" onclick={() => (ui.reposPlein = true)}>
        <div class="petit gris">Repos</div>
        <div class="temps chiffres">{formatChrono(minuteur.restantSec)}</div>
      </button>
      <button class="btn reglage" aria-label="Retirer 15 secondes" onclick={() => minuteur.ajouter(-15)}>−15</button>
      <button class="btn reglage" aria-label="Ajouter 15 secondes" onclick={() => minuteur.ajouter(15)}>+15</button>
      <button class="btn" onclick={() => minuteur.passer()}>Passer</button>
    </div>
    {#if ui.ensuite}
      <button class="ensuite" onclick={allerEnsuite}>Ensuite : <strong>{ui.ensuite.texte}</strong></button>
    {/if}
  </div>
{:else if minuteur.termine}
  <div class={['barre fini', { plein: ui.pleinEcran }]}>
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
  .barre.plein {
    bottom: calc(var(--bas) + 8px);
  }
  .gauche {
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    text-align: left;
  }
  .ecran-repos {
    position: fixed;
    inset: 0;
    z-index: 45;
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: calc(var(--haut) + 8px) calc(var(--droite) + 16px) calc(var(--bas) + 16px) calc(var(--gauche) + 16px);
    background: var(--fond);
    max-width: 720px;
    margin: 0 auto;
    animation: monte 0.2s ease-out;
  }
  .haut {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-weight: 700;
    font-size: 1.1rem;
  }
  .anneau {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .anneau svg {
    width: min(78vw, 46vh, 340px);
    height: min(78vw, 46vh, 340px);
    transform: rotate(-90deg);
  }
  .piste,
  .arc {
    fill: none;
    stroke-width: 5;
  }
  .piste {
    stroke: var(--carte-2);
  }
  .arc {
    stroke: var(--bleu);
    stroke-linecap: round;
    transition: stroke-dashoffset 0.25s linear;
  }
  .grand-temps {
    position: absolute;
    font-size: clamp(3.5rem, 18vw, 5.5rem);
    font-weight: 800;
    letter-spacing: -0.02em;
  }
  .reglages-repos {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .reglages-repos .btn {
    min-height: 60px;
    font-size: 1.2rem;
  }
  .suivant {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    margin: 0;
    text-align: left;
    color: var(--texte);
    font-size: 1.05rem;
  }
  @keyframes monte {
    from {
      opacity: 0;
      transform: translateY(16px);
    }
  }
  .ensuite {
    position: relative;
    display: block;
    width: 100%;
    min-height: 36px;
    padding: 0 14px 8px;
    margin-top: -4px;
    border: 0;
    background: none;
    color: var(--texte-2);
    font-size: 0.9rem;
    text-align: left;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .reglage {
    padding: 0 10px;
    min-width: 52px;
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
    padding: 8px 8px 8px 14px;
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
