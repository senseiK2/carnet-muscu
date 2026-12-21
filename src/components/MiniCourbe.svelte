<script lang="ts">
  // Mini-courbe (sparkline) : une valeur par semaine, les semaines vides sont sautées.
  let { points, largeur = 76, hauteur = 30 }: { points: (number | null)[]; largeur?: number; hauteur?: number } = $props();

  const trace = $derived.by(() => {
    const valeurs = points.filter((p): p is number => p !== null);
    if (valeurs.length === 0) return null;
    const min = Math.min(...valeurs);
    const max = Math.max(...valeurs);
    const etendue = max - min || 1;
    const pas = points.length > 1 ? (largeur - 6) / (points.length - 1) : 0;
    const xy: [number, number][] = [];
    points.forEach((p, i) => {
      if (p === null) return;
      const y = max === min ? hauteur / 2 : 3 + (1 - (p - min) / etendue) * (hauteur - 6);
      xy.push([3 + i * pas, y]);
    });
    return { chemin: xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '), dernier: xy[xy.length - 1] };
  });
</script>

<svg class="mini" width={largeur} height={hauteur} viewBox={`0 0 ${largeur} ${hauteur}`} aria-hidden="true">
  {#if trace}
    <polyline points={trace.chemin} fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
    <circle cx={trace.dernier[0]} cy={trace.dernier[1]} r="3" fill="currentColor" />
  {/if}
</svg>

<style>
  .mini {
    flex: none;
    display: block;
  }
</style>
