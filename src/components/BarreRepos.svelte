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

  // Quand le plein écran s'ouvre ou se ferme, un voile invisible absorbe les taps
  // une demi-seconde : la deuxième touche d'un double tap ne fait rien d'autre.
  let voile = $state(false);
  let etaitPlein = false;
  $effect(() => {
    if (plein === etaitPlein) return;
    etaitPlein = plein;
    voile = true;
    const t = setTimeout(() => (voile = false), 500);
    return () => clearTimeout(t);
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
        <circle cx="50" cy="50" r="43.5" class="fonte" />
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
      <button class="suivant" onclick={allerEnsuite}>
        <span class="gris">Ensuite, {ui.ensuite.numero.toLowerCase()}</span>
        <span class="serie">{ui.ensuite.serie}</span>
        <span>{ui.ensuite.detail}</span>
        {#if ui.ensuite.puis}<span>puis <strong>{ui.ensuite.puis}</strong></span>{/if}
      </button>
    {/if}
    {#if !ui.ensuite && ui.terminer}
      <button class="btn primaire bloc grand" onclick={() => ui.terminer?.()}>Terminer la séance</button>
    {/if}
    <button class={['btn bloc grand', { primaire: !!ui.ensuite }]} onclick={() => minuteur.passer()}>Passer le repos</button>
  </div>
{/if}

{#if voile}<div class="voile" aria-hidden="true"></div>{/if}

{#if minuteur.termine}
  <div class="flash" aria-hidden="true"></div>
{/if}

{#if minuteur.etat && !plein}
  <div class={['barre', { plein: ui.pleinEcran }]} role="timer" aria-label="Repos restant">
    <div class="progres" style:transform={`scaleX(${minuteur.progression})`}></div>
    <div class="contenu">
      <button class="flex1 gauche" aria-label="Afficher le repos en plein écran" onclick={() => (ui.reposPlein = true)}>
        <div class="temps chiffres">{formatChrono(minuteur.restantSec)}</div>
      </button>
      <button class="btn reglage" aria-label="Retirer 15 secondes" onclick={() => minuteur.ajouter(-15)}>−15</button>
      <button class="btn reglage" aria-label="Ajouter 15 secondes" onclick={() => minuteur.ajouter(15)}>+15</button>
      <button class="btn" onclick={() => minuteur.passer()}>Passer</button>
    </div>
    {#if ui.ensuite && !ui.pleinEcran}
      <button class="ensuite" onclick={allerEnsuite}>Ensuite : <strong>{ui.ensuite.texte}</strong></button>
    {/if}
  </div>
{:else if minuteur.termine}
  <div class={['barre fini', { plein: ui.pleinEcran }]}>
    <div class="contenu"><div class="temps">Repos terminé, c’est parti !</div></div>
  </div>
{/if}

<style>
  .voile {
    position: fixed;
    inset: 0;
    z-index: 70;
  }
  .barre {
    position: fixed;
    left: 8px;
    right: 8px;
    bottom: calc(var(--nav) + var(--bas) + 8px);
    z-index: 40;
    border-radius: 6px;
    background: var(--carte-2);
    font-family: var(--police-titre);
    font-size: 1.3rem;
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
    font-family: var(--police-titre);
    font-size: 1.3rem;
    max-width: 720px;
    margin: 0 auto;
    animation: monte 0.2s ease-out;
  }
  .haut {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-weight: 700;
    font-size: 1.35rem;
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
    max-width: 340px;
    width: 100%;
    height: 100%;
    max-height: 340px;
    transform: rotate(-90deg);
  }
  .piste,
  .arc {
    fill: none;
    stroke-width: 5;
  }
  .fonte {
    fill: #a91d15;
  }
  .piste {
    stroke: var(--bord);
  }
  .arc {
    stroke: #d8392e;
    transition: stroke-dashoffset 0.25s linear;
  }
  .grand-temps {
    position: absolute;
    font-size: clamp(3.6rem, min(34vw, 17vh), 8.4rem);
    line-height: 1;
    color: #fff;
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
    font-size: 1.6rem;
  }
  .ecran-repos .grand {
    font-size: 1.8rem;
    border-radius: 6px;
  }
  .suivant {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    padding: 0;
    border: 0;
    background: none;
    line-height: 1.25;
    text-align: left;
    color: var(--texte);
  }
  .serie {
    font-size: 2.6rem;
    font-weight: 700;
    line-height: 1.1;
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
    font-size: 1.2rem;
    text-align: left;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .reglage {
    padding: 0 10px;
    min-width: 52px;
  }
  .contenu .btn {
    border: 0;
    background: none;
  }
  .barre.fini {
    border-color: var(--accent);
  }
  .progres {
    position: absolute;
    inset: 0;
    background: color-mix(in srgb, var(--rouge) 22%, transparent);
    transform-origin: left;
  }
  .contenu {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 0 0 14px;
    min-height: 54px;
  }
  .temps {
    font-size: 2.2rem;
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
