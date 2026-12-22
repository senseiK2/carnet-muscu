<script lang="ts">
  // Un nombre compté à la craie : des bâtons, barrés par cinq.
  let { nombre, taille = 26 }: { nombre: number; taille?: number } = $props();
  const paquets = $derived(Array.from({ length: Math.ceil(nombre / 5) }, (_, i) => Math.min(5, nombre - i * 5)));
</script>

<span class="craie" aria-hidden="true">
  {#each paquets as n, i (i)}
    <svg viewBox={`0 0 ${n === 5 ? 60 : 4 + n * 12} 60`} style:height={`${taille}px`}>
      {#each Array.from({ length: Math.min(4, n) }) as _, k (k)}
        <path d={`M${10 + k * 12} ${8 + (k % 2) * 2} L${8 + k * 12} ${52 - (k % 2) * 3}`} />
      {/each}
      {#if n === 5}<path d="M2 44 L56 16" />{/if}
    </svg>
  {/each}
</span>

<style>
  .craie {
    display: inline-flex;
    gap: 5px;
    align-items: center;
  }
  path {
    fill: none;
    stroke: currentColor;
    stroke-width: 5;
    stroke-linecap: round;
  }
</style>
