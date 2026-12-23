<script lang="ts">
  import { minuteur } from '../lib/minuteur.svelte';
  import { formatChrono } from '../lib/dates';
  import { lienMinuteur, lireReglages } from '../lib/reglages';
  import { live } from '../lib/live.svelte';
  import { ui } from '../lib/ui.svelte';

  // Réglage facultatif : un vrai minuteur iOS, qui sonne écran verrouillé.
  const reglages = live(() => () => lireReglages(), undefined as Awaited<ReturnType<typeof lireReglages>> | undefined);
  const iphone = $derived((reglages.valeur?.minuteurIphone ?? 'non') !== 'non');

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

  // Record : le disque devient jaune trois secondes, puis le décompte revient.
  $effect(() => {
    if (!ui.exploit) return;
    const t = setTimeout(() => (ui.exploit = null), 3200);
    return () => clearTimeout(t);
  });

  // Anneau de progression.
  const RAYON = 46;
  const CIRCONFERENCE = 2 * Math.PI * RAYON;
</script>

<svelte:document onvisibilitychange={visibilite} />

{#if plein && minuteur.etat}
  {const exploit = $derived(ui.exploit)}
  <div class="ecran-repos" role="timer" aria-label="Repos restant">
    <div class="haut">
      <span class="gris">Repos</span>
      <button class="btn discret" onclick={() => (ui.reposPlein = false)}>Voir la séance</button>
    </div>
    <div class={['anneau', { record: exploit }]}>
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
      {#if exploit}
        <div class="exploit" aria-live="assertive">
          <span>Record</span>
          <strong>{exploit.serie}</strong>
          <span class="reps">{exploit.reps}</span>
          <span>{exploit.avant}</span>
        </div>
      {:else}
        <div class="grand-temps chiffres">{formatChrono(minuteur.restantSec)}</div>
      {/if}
    </div>
    <div class={['reglages-repos', { trois: iphone }]}>
      <button class="btn" aria-label="Retirer 15 secondes" onclick={() => minuteur.ajouter(-15)}>−15 s</button>
      <button class="btn" aria-label="Ajouter 15 secondes" onclick={() => minuteur.ajouter(15)}>+15 s</button>
      {#if iphone}<a class="btn" href={lienMinuteur(minuteur.restantSec)} aria-label="Lancer le minuteur de l’iPhone">Minuteur</a>{/if}
    </div>
    {#if ui.faite}
      {const f = $derived(ui.faite)}
      <div class="faite">
        <span class="gris">{f.texte}</span>
        <div>
          {#if f.basculerEchec}<button class={['btn discret', { oui: f.echec }]} aria-pressed={f.echec} onclick={f.basculerEchec}>Échec</button>{/if}
          {#if f.degressive}<button class="btn discret" onclick={f.degressive}>Dégressive</button>{/if}
          <button class="btn discret" onclick={f.annuler}>Annuler</button>
        </div>
      </div>
    {/if}
    {#if ui.ensuite?.conseil}
      {const c = $derived(ui.ensuite.conseil)}
      <div class="conseil">
        <span>{c.raison}</span>
        <button class="btn" onclick={c.faire}>{c.bouton}</button>
      </div>
    {/if}
    {#if ui.ensuite}
      <button class="suivant" onclick={allerEnsuite}>
        <span class="gris">Ensuite, {ui.ensuite.numero.toLowerCase()}</span>
        <span class="serie">{ui.ensuite.serie}</span>
        {#if ui.ensuite.disques}
          <span class="changer">
            <span class="cote" aria-hidden="true">
              <i class="bague"></i>
              {#each ui.ensuite.disques.cote as { disque, neuf }, i (i)}
                <i class={['disque', { neuf }]} style:height={`${disque.hauteur}%`} style:width={`${disque.largeur * 0.42}px`} style:background={disque.fond}></i>
              {/each}
              <i class="manchon"></i>
            </span>
            {ui.ensuite.disques.texte}
          </span>
        {:else}
          <span>{ui.ensuite.detail}</span>
        {/if}
        {#if ui.ensuite.puis}<span>puis <strong>{ui.ensuite.puis}</strong></span>{/if}
      </button>
    {/if}
    {#if !ui.ensuite && ui.terminer}
      <button class="btn primaire bloc grand" onclick={() => ui.terminer?.()}>Terminer la séance</button>
    {/if}
    <!-- En gris : pendant le repos, il n'y a rien à toucher. Le blanc est réservé à « Valider » et « Terminer ». -->
    <button class="btn bloc grand" onclick={() => minuteur.passer()}>Passer le repos</button>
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
    /* Tournée d'un quart de tour, l'image dépasse de sa place : elle ne doit pas prendre les taps. */
    pointer-events: none;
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
  }
  .grand-temps {
    position: absolute;
    font-size: clamp(3.6rem, min(34vw, 17vh), 8.4rem);
    line-height: 1;
    color: #fff;
    font-weight: 800;
    letter-spacing: -0.02em;
  }
  /* Record : le disque du repos prend la couleur des 15 kg. */
  .record .fonte {
    fill: #f2bd1d;
  }
  .record .arc {
    stroke: #d9a514;
  }
  .exploit {
    position: absolute;
    display: flex;
    flex-direction: column;
    align-items: center;
    color: #1b1a19;
    font-size: 1.5rem;
    font-weight: 600;
    line-height: 1.15;
    max-width: 70%;
    text-align: center;
    animation: monte 0.18s ease-out;
  }
  .exploit > span:last-child {
    font-size: 1.3rem;
    text-wrap: balance;
  }
  .conseil {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    line-height: 1.15;
  }
  .conseil span {
    text-wrap: balance;
  }
  .conseil .btn {
    flex: none;
  }
  .exploit strong {
    font-size: clamp(3rem, min(24vw, 12vh), 5.8rem);
    font-weight: 800;
    line-height: 1;
  }
  .exploit .reps {
    font-size: 2rem;
    font-weight: 700;
  }
  /* La série qu'on vient de faire : une ligne discrète, corrigeable. */
  .faite {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin: -4px 0;
    border-block: 1px solid var(--bord);
  }
  .faite > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .faite > div {
    display: flex;
    flex: none;
  }
  .faite .btn {
    min-width: 0;
    padding: 0 10px;
    color: var(--texte-2);
  }
  .faite .btn:last-child {
    padding-right: 0;
  }
  .faite .oui {
    color: var(--orange);
    text-decoration: underline;
    text-underline-offset: 4px;
  }
  .changer {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .cote {
    margin-top: 6px;
    flex: none;
    display: flex;
    align-items: center;
    height: 44px;
  }
  .cote i {
    flex: none;
    margin-right: 2px;
  }
  .cote .disque {
    border-radius: 3px;
  }
  .cote .neuf {
    outline: 2px solid var(--texte);
    outline-offset: 1px;
    margin-inline: 2px 4px;
  }
  .cote .bague {
    width: 6px;
    height: 20px;
    background: #d2cdc3;
  }
  .cote .manchon {
    width: 26px;
    height: 10px;
    border-radius: 0 3px 3px 0;
    background: #d2cdc3;
  }
  .reglages-repos {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .reglages-repos.trois {
    grid-template-columns: 1fr 1fr 1fr;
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
    top: calc(var(--haut) + 8px);
    bottom: auto;
  }
  @media (max-height: 700px) {
    .ecran-repos {
      gap: 8px;
    }
    .reglages-repos .btn {
      min-height: 52px;
    }
    .serie {
      font-size: 2.2rem;
    }
  }
  /* Téléphone couché : le disque à gauche, le reste à droite. */
  @media (orientation: landscape) and (max-height: 500px) {
    .ecran-repos {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
      grid-auto-rows: min-content;
      gap: 6px 20px;
      max-width: none;
      overflow-y: auto;
    }
    .ecran-repos > :global(*) {
      grid-column: 2;
    }
    .anneau {
      grid-column: 1;
      grid-row: 1 / span 6;
      height: calc(100dvh - 40px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .ecran-repos,
    .exploit {
      animation: none;
    }
    .flash {
      animation: none;
      background: color-mix(in srgb, var(--accent) 30%, transparent);
    }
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
