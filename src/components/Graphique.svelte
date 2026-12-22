<script lang="ts">
  // Courbe uPlot responsive, aux couleurs du thème. Axe X en dates (secondes Unix).
  // Lecture au doigt : toucher la courbe sélectionne le point le plus proche, dont
  // les valeurs s'affichent sous le graphique (le dernier point par défaut).
  import uPlot from 'uplot';
  import 'uplot/dist/uPlot.min.css';
  import { nombre } from '../lib/format';

  export interface SerieGraphique {
    libelle: string;
    couleur: string;
    valeurs: (number | null)[];
    pointsSeuls?: boolean;
    epaisseur?: number;
    unite?: string;
  }

  let {
    x,
    series,
    unite = 'kg',
    hauteur = 240,
    format = 'jour',
  }: { x: number[]; series: SerieGraphique[]; unite?: string; hauteur?: number; format?: 'jour' | 'mois' | 'annee' } = $props();

  let conteneur = $state<HTMLDivElement>();
  let selection = $state<number | null>(null);
  const index = $derived(selection !== null && selection < x.length ? selection : x.length - 1);
  const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

  function dateTexte(sec: number, f = format): string {
    const d = new Date(sec * 1000);
    if (f === 'annee') return String(d.getFullYear());
    if (f === 'mois') return `${MOIS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
    return `${d.getDate()} ${MOIS[d.getMonth()]}`;
  }

  // Bornes de l'axe des dates, calculées à partir des données (avec une marge) :
  // un seul point donnerait sinon un axe de plusieurs décennies.
  function bornesX(): [number, number] {
    const min = Math.min(...x);
    const max = Math.max(...x);
    if (!Number.isFinite(min)) return [0, 1];
    const marge = max === min ? 15 * 86400 : (max - min) * 0.04;
    return [min - marge, max + marge];
  }

  $effect(() => {
    const el = conteneur;
    if (!el) return;
    const style = getComputedStyle(document.documentElement);
    const teinte = (c: string) => (c.startsWith('var(') ? style.getPropertyValue(c.slice(4, -1)).trim() : c);
    const gris = style.getPropertyValue('--gris').trim() || '#7d879a';
    const grille = style.getPropertyValue('--bord').trim() || '#2f3542';
    const axe = { stroke: gris, grid: { stroke: grille, width: 1 }, ticks: { stroke: grille, width: 1 }, font: '600 15px "Saira Extra Condensed", system-ui' };
    // Graduations de l'axe X prises sur les dates des points (jamais « 2025, 2025, 2026 ») :
    // au plus une graduation tous les 70 px, réparties régulièrement.
    const graduations = (u: uPlot): number[] => {
      const max = Math.max(1, Math.floor((u.bbox.width / devicePixelRatio) / 70));
      if (x.length <= max) return [...x];
      const pas = (x.length - 1) / (max - 1 || 1);
      return [...new Set(Array.from({ length: max }, (_, i) => x[Math.round(i * pas)]))];
    };
    const opts: uPlot.Options = {
      width: el.clientWidth || 340,
      height: hauteur,
      padding: [12, 8, 0, 0],
      cursor: { drag: { x: false, y: false }, points: { size: 8 } },
      legend: { show: false },
      hooks: {
        setCursor: [
          (u) => {
            if (u.cursor.idx != null) selection = u.cursor.idx;
          },
        ],
      },
      scales: {
        x: {
          time: false,
          // Un seul point : on élargit l'axe de ±15 jours pour garder des dates lisibles.
          range: bornesX(),
        },
        // Axe vertical serré autour des valeurs (une seule pesée ne doit pas donner 50 → 150 kg).
        y: {
          range: (_u, min, max) => {
            if (min == null || max == null) return [0, 1];
            const marge = Math.max((max - min) * 0.15, Math.abs(max) * 0.02, 1);
            return [Math.max(0, min - marge), max + marge];
          },
        },
      },
      axes: [
        {
          ...axe,
          splits: (u) => graduations(u),
          values: (_u, splits) => splits.map((s) => dateTexte(s)),
        },
        { ...axe, size: 46, values: (_u, splits) => splits.map((s) => nombre(s, 1)) },
      ],
      series: [
        { label: 'Date' },
        ...series.map((s) => ({
          label: s.libelle,
          stroke: teinte(s.couleur),
          width: s.pointsSeuls ? 0 : (s.epaisseur ?? 2.5),
          points: { show: s.pointsSeuls || x.length <= 80, size: s.pointsSeuls ? 6 : 7, fill: teinte(s.couleur), stroke: teinte(s.couleur) },
          spanGaps: true,

        })),
      ],
    };
    const donnees = [x, ...series.map((s) => s.valeurs)] as uPlot.AlignedData;
    const graphe = new uPlot(opts, donnees, el);
    // Toucher / glisser le doigt : on place le curseur sur le point le plus proche.
    const surface = graphe.over;
    const viser = (e: PointerEvent) => {
      const r = surface.getBoundingClientRect();
      const left = Math.min(Math.max(0, e.clientX - r.left), r.width);
      const i = graphe.posToIdx(left);
      if (i == null) return;
      selection = i;
      graphe.setCursor({ left: graphe.valToPos(x[i], 'x'), top: e.clientY - r.top });
    };
    surface.addEventListener('pointerdown', viser);
    surface.addEventListener('pointermove', viser);
    const obs = new ResizeObserver(() => graphe.setSize({ width: el.clientWidth, height: hauteur }));
    obs.observe(el);
    return () => {
      obs.disconnect();
      surface.removeEventListener('pointerdown', viser);
      surface.removeEventListener('pointermove', viser);
      graphe.destroy();
    };
  });
</script>

<div class="graphique" bind:this={conteneur}></div>
{#if x.length}
  <div class="point-lu" aria-live="polite">
    <span class="date">{dateTexte(x[index])}</span>
    {#each series as s (s.libelle)}
      {const v = $derived(s.valeurs[index])}
      <span class="val">
        <span class="pastille" style:background={s.couleur}></span>
        {s.libelle} : <strong class="chiffres">{v == null ? '—' : `${nombre(v, 1)} ${s.unite ?? unite}`}</strong>
      </span>
    {/each}
  </div>
{/if}

<style>
  .graphique {
    width: 100%;
    min-height: 200px;
  }
  .graphique :global(.u-over) {
    touch-action: pan-y;
  }
  .point-lu {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
    padding: 8px 4px 2px;
    font-size: 1.2rem;
    color: var(--texte-2);
  }
  .point-lu .date {
    font-weight: 700;
    color: var(--texte);
  }
  .point-lu strong {
    color: var(--texte);
  }
  .pastille {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    margin-right: 2px;
  }
</style>
