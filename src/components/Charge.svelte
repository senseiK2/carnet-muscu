<script lang="ts">
  // Dessin de la charge : barre et disques, haltère, pile de plaques, lest
  // suspendu ou, sans charge, un bâton de craie par répétition.
  import { DISQUES, disquesParCote, poidsBarre } from '../lib/disques';
  import { nombre } from '../lib/format';

  let { charge, reps, materiel, entiere = false }: { charge: number; reps: number; materiel?: string; /** Barre entière, disques des deux côtés. */ entiere?: boolean } = $props();

  const barre = $derived(poidsBarre(materiel));
  const disques = $derived(barre === undefined ? [] : disquesParCote(charge, barre).disques);
  /** Beaucoup de disques : on les amincit pour que la barre tienne à l'écran. */
  const serrage = $derived(Math.min(1, (entiere ? 100 : 270) / Math.max(1, disques.reduce((t, d) => t + d.largeur + 2, 0))));

  /** Pile de plaques : la charge choisie, avec quelques crans autour. */
  const pile = $derived.by(() => {
    const dessous = Math.min(6, Math.max(0, Math.ceil(charge / 5) - 1));
    // `entre` : une plaque sur deux, comptée depuis celle qui est choisie, s'efface quand la place manque.
    return Array.from({ length: 11 }, (_, i) => ({ v: charge + (i - dessous) * 5, entre: (i - dessous) % 2 !== 0 }));
  });
  const lest = $derived(DISQUES.find((d) => charge >= d.kg) ?? DISQUES[DISQUES.length - 1]);
  const batons = $derived(Math.min(60, reps));
  const paquets = $derived(Array.from({ length: Math.ceil(batons / 5) }, (_, i) => Math.min(5, batons - i * 5)));
</script>

<div class="charge" aria-hidden="true">
  {#if barre !== undefined}
    <div class={['barre-dessin', { entiere }]}>
      {#if entiere}
        <span class="manchon"></span>
        {#each disques.toReversed() as d, i (i)}
          <span class="disque" style:width={`${d.largeur * serrage}px`} style:height={`${d.hauteur}%`} style:background={d.fond} style:color={d.encre}
            >{d.kg >= 5 && serrage > 0.7 ? d.kg : ''}</span
          >
        {/each}
        <span class="bague"></span>
      {/if}
      <span class="tige"></span>
      <span class="bague"></span>
      {#each disques as d, i (i)}
        <span class="disque" style:width={`${d.largeur * serrage}px`} style:height={`${d.hauteur}%`} style:background={d.fond} style:color={d.encre}
          >{d.kg >= 5 && serrage > 0.7 ? d.kg : ''}</span
        >
      {/each}
      <span class="manchon"></span>
    </div>
  {:else if charge === 0}
    <div class="craie">
      {#each paquets as n, i (i)}
        <svg viewBox="0 0 60 60" style:width={paquets.length > 6 ? '40px' : '64px'}>
          {#each Array.from({ length: Math.min(4, n) }) as _, k (k)}
            <path d={`M${10 + k * 12} ${8 + (k % 2) * 2} L${8 + k * 12} ${52 - (k % 2) * 3}`} />
          {/each}
          {#if n === 5}<path d="M2 44 L56 16" />{/if}
        </svg>
      {/each}
    </div>
  {:else if materiel === 'Haltères'}
    <div class="haltere">
      {#each [0, 1] as cote (cote)}
        <span class="tete" style:width={`${Math.min(118, 70 + charge * 0.8)}px`} style:height={`${Math.min(88, 42 + charge * 0.9)}%`}>{nombre(charge, 2)}</span>
        {#if cote === 0}<span class="poignee"></span>{/if}
      {/each}
    </div>
  {:else if materiel === 'Kettlebell'}
    <svg class="kettlebell" viewBox="0 0 120 130">
      <path d="M36 62 C24 14 40 8 60 8 S96 14 84 62" class="anse" />
      <circle cx="60" cy="82" r="42" class="boule" />
      <text x="60" y="94">{nombre(charge, 2)}</text>
    </svg>
  {:else if materiel === 'Machine' || materiel === 'Poulie'}
    <div class="pile-plaques">
      {#each pile as { v, entre } (v)}
        <span class={{ levee: v <= charge, entre }}>{nombre(v, 2)}{#if v === charge}<i></i>{/if}</span>
      {/each}
    </div>
  {:else}
    <div class="lest">
      <span class="chaine"></span>
      <span class="rond" style:background={lest.fond} style:color={lest.encre}><b>{nombre(charge, 2)}</b><i></i></span>
    </div>
  {/if}
</div>

<style>
  /* La hauteur varie selon la place : chiffres et plaques suivent (unités cqh). */
  .charge {
    container-type: size;
    height: clamp(84px, 23vh, 236px);
    margin: 0 -12px;
    background: var(--carte);
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 800;
    font-size: 24px;
    line-height: 1;
  }
  .barre-dessin {
    width: 100%;
    height: calc(100% - 20px);
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .barre-dessin > * {
    flex: none;
  }
  .tige {
    width: 40px;
    height: 12px;
    margin-right: -2px;
    background: #a7a39b;
  }
  .entiere .tige {
    flex: 1;
    margin: 0 -2px;
  }
  .entiere .manchon {
    width: 28px;
    border-radius: 4px;
  }
  .entiere {
    padding: 0 12px;
  }
  .bague {
    width: 12px;
    height: 40px;
    background: #d2cec5;
  }
  .manchon {
    width: 72px;
    height: 24px;
    border-radius: 0 4px 4px 0;
    background: #d2cec5;
  }
  .disque {
    font-size: min(1em, 20cqh);
    display: grid;
    place-items: center;
    border-radius: 5px;
    box-shadow:
      0 0 0 1px rgb(0 0 0 / 0.15),
      inset -5px 0 0 rgb(0 0 0 / 0.22),
      inset 3px 0 0 rgb(255 255 255 / 0.22);
  }
  .haltere {
    height: 100%;
    display: flex;
    align-items: center;
  }
  .tete {
    display: grid;
    place-items: center;
    background: #4a4642;
    color: #f1eee6;
    font-size: min(44px, 32cqh);
    line-height: 1;
    clip-path: polygon(14% 0, 86% 0, 100% 16%, 100% 84%, 86% 100%, 14% 100%, 0 84%, 0 16%);
  }
  .poignee {
    width: 92px;
    height: 32px;
    border: solid #a7a39b;
    border-width: 0 12px;
    background: repeating-linear-gradient(90deg, #d2cec5 0 5px, #b3aea5 5px 7px);
  }
  .kettlebell {
    height: 88%;
  }
  .anse {
    fill: none;
    stroke: #a7a39b;
    stroke-width: 13;
  }
  .boule {
    fill: #4a4642;
  }
  .kettlebell text {
    fill: #f1eee6;
    text-anchor: middle;
    font-size: 36px;
  }
  .pile-plaques {
    height: calc(100% - 20px);
    width: 200px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .pile-plaques span {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
    align-items: center;
    padding-left: 10px;
    border-radius: 2px;
    background: var(--bord);
    color: var(--texte-2);
    font-size: 13px;
  }
  .pile-plaques .levee {
    background: #d2cec5;
    color: #1b1a19;
  }
  :global(:root.clair) .pile-plaques .levee {
    background: #45413d;
    color: #ffffff;
  }
  .pile-plaques i {
    position: absolute;
    left: 150px;
    width: 88px;
    height: 8px;
    border-radius: 4px;
    background: #f2bd1d;
  }
  .pile-plaques i::after {
    content: '';
    position: absolute;
    right: -10px;
    top: -8px;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: #f2bd1d;
  }
  .lest {
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .chaine {
    width: 8px;
    flex: 1;
    background: repeating-linear-gradient(180deg, #a7a39b 0 8px, transparent 8px 11px);
  }
  .rond {
    position: relative;
    height: 74%;
    aspect-ratio: 1;
    margin-bottom: 12px;
    border-radius: 50%;
    box-shadow: inset 0 0 0 8px rgb(0 0 0 / 0.18);
    text-align: center;
  }
  .rond b {
    display: block;
    padding-top: 12%;
    font-size: min(32px, 19cqh);
    line-height: 1.2;
  }
  .rond i {
    position: absolute;
    inset: 0;
    margin: auto;
    width: min(24px, 15cqh);
    height: min(24px, 15cqh);
    border-radius: 50%;
    background: var(--carte);
    box-shadow: 0 0 0 5px #d2cec5;
  }
  /* Peu de hauteur : une plaque sur deux, puis seulement celle qui est choisie. */
  @container (max-height: 175px) {
    .pile-plaques .entre {
      display: none;
    }
  }
  @container (max-height: 120px) {
    .pile-plaques span:not(:has(i)) {
      font-size: 0;
    }
    .pile-plaques span:has(i) {
      flex: 0 0 15px;
    }
    .pile-plaques i::after {
      top: -6px;
      width: 20px;
      height: 20px;
    }
  }
  /* Plus de place du tout (petit écran, longue liste de séries) : le dessin s'efface. */
  @container (max-height: 44px) {
    .charge > * {
      display: none;
    }
  }
  .craie {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px 18px;
    padding: 0 16px;
  }
  .craie path {
    fill: none;
    stroke: var(--texte);
    stroke-width: 4;
    stroke-linecap: round;
  }
  @media (max-height: 700px) {
    .charge {
      height: 15vh;
      min-height: 84px;
      font-size: 18px;
    }
  }
</style>
