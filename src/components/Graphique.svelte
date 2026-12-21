<script lang="ts">
  // Courbe uPlot responsive, aux couleurs du thème. Axe X en dates (secondes Unix).
  import uPlot from 'uplot';
  import 'uplot/dist/uPlot.min.css';
  import { nombre } from '../lib/format';

  export interface SerieGraphique {
    libelle: string;
    couleur: string;
    valeurs: (number | null)[];
    pointsSeuls?: boolean;
    epaisseur?: number;
  }

  let {
    x,
    series,
    unite = 'kg',
    hauteur = 240,
    format = 'jour',
  }: { x: number[]; series: SerieGraphique[]; unite?: string; hauteur?: number; format?: 'jour' | 'mois' | 'annee' } = $props();

  let conteneur = $state<HTMLDivElement>();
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
    const gris = style.getPropertyValue('--gris').trim() || '#7d879a';
    const grille = style.getPropertyValue('--bord').trim() || '#2f3542';
    const axe = { stroke: gris, grid: { stroke: grille, width: 1 }, ticks: { stroke: grille, width: 1 }, font: '12px system-ui' };
    const opts: uPlot.Options = {
      width: el.clientWidth || 340,
      height: hauteur,
      padding: [12, 8, 0, 0],
      cursor: { drag: { x: false, y: false }, points: { size: 8 } },
      legend: { show: true, live: true },
      scales: {
        x: {
          time: false,
          // Un seul point : on élargit l'axe de ±15 jours pour garder des dates lisibles.
          range: bornesX(),
        },
      },
      axes: [
        {
          ...axe,
          values: (_u, splits) => splits.map((s) => dateTexte(s)),
          space: 60,
        },
        { ...axe, size: 46, values: (_u, splits) => splits.map((s) => nombre(s, 1)) },
      ],
      series: [
        { label: 'Date', value: (_u, v) => (v == null ? '—' : dateTexte(v)) },
        ...series.map((s) => ({
          label: s.libelle,
          stroke: s.couleur,
          width: s.pointsSeuls ? 0 : (s.epaisseur ?? 2.5),
          points: { show: true, size: s.pointsSeuls ? 6 : 7, fill: s.couleur, stroke: s.couleur },
          spanGaps: true,
          value: (_u: uPlot, v: number | null) => (v == null ? '—' : `${nombre(v, 1)} ${unite}`),
        })),
      ],
    };
    const donnees = [x, ...series.map((s) => s.valeurs)] as uPlot.AlignedData;
    const graphe = new uPlot(opts, donnees, el);
    const obs = new ResizeObserver(() => graphe.setSize({ width: el.clientWidth, height: hauteur }));
    obs.observe(el);
    return () => {
      obs.disconnect();
      graphe.destroy();
    };
  });
</script>

<div class="graphique" bind:this={conteneur}></div>

<style>
  .graphique {
    width: 100%;
    min-height: 200px;
  }
  .graphique :global(.u-legend) {
    color: var(--texte-2);
    font-size: 0.85rem;
  }
  .graphique :global(.u-legend .u-marker) {
    border-radius: 50%;
  }
</style>
