<script lang="ts">
  // Une ligne « tendance » d'exercice, façon Apple Forme : valeur actuelle,
  // flèche et écart sur 4 semaines (ou 12), mini-courbe des 12 dernières semaines.
  import type { Tendance } from '../lib/calculs';
  import type { Exercice } from '../lib/types';
  import { nombre } from '../lib/format';
  import Vignette from './Vignette.svelte';
  import MiniCourbe from './MiniCourbe.svelte';

  let { exercice, tendance }: { exercice: Exercice; tendance: Tendance } = $props();

  const unite = $derived(tendance.mesure === 'reps' ? 'reps' : 'kg');
  const libelle = $derived(tendance.mesure === 'unrm' ? 'Max estimé' : tendance.mesure === 'charge' ? 'Charge max' : 'Reps max');
  const ecart = $derived(
    tendance.ecart4 !== undefined
      ? { v: tendance.ecart4, periode: '4 sem.' }
      : tendance.ecart12 !== undefined
        ? { v: tendance.ecart12, periode: '12 sem.' }
        : null,
  );
  const texteEcart = $derived.by(() => {
    if (!ecart) return 'Nouveau';
    if (tendance.sens === 'stable') return `Stable sur ${ecart.periode}`;
    const signe = ecart.v > 0 ? '+' : '−';
    return `${tendance.sens === 'hausse' ? '↑' : '↓'} ${signe}${nombre(Math.abs(ecart.v), 1)} ${unite} sur ${ecart.periode}`;
  });
</script>

<a class="element tendance" href={`#/progression/${exercice.id}`}>
  <Vignette {exercice} taille={44} />
  <span class="flex1 texte">
    <span class="gras nom">{exercice.nom}</span>
    <span class={['ecart', tendance.sens]}>{texteEcart}</span>
  </span>
  <span class={['courbe', tendance.sens]}><MiniCourbe points={tendance.points} largeur={56} /></span>
  <span class="valeur">
    <span class="chiffres gras">{nombre(tendance.actuel, tendance.mesure === 'reps' ? 0 : 1)}</span>
    <span class="petit gris">{libelle}</span>
  </span>
</a>

<style>
  .tendance {
    gap: 10px;
  }
  .texte {
    min-width: 0;
  }
  .nom {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    line-height: 1.25;
  }
  .ecart {
    display: block;
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--texte-2);
  }
  .ecart.hausse,
  .courbe.hausse {
    color: var(--accent);
  }
  .ecart.baisse,
  .courbe.baisse {
    color: var(--orange);
  }
  .courbe {
    color: var(--bleu);
  }
  .valeur {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    min-width: 58px;
    text-align: right;
  }
  .valeur .chiffres {
    font-size: 1.15rem;
  }
  @media (max-width: 360px) {
    .courbe {
      display: none;
    }
  }
</style>
