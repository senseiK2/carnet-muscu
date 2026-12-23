<script lang="ts">
  // Une ligne « tendance » d'exercice, façon Apple Forme : valeur actuelle,
  // flèche et écart sur 4 semaines (ou 12), mini-courbe des 12 dernières semaines.
  import type { Tendance } from '../lib/calculs';
  import type { Exercice } from '../lib/types';
  import { ecartJours, formatDateAnnee, formatDateCourte } from '../lib/dates';
  import { nombre } from '../lib/format';
  import { jour } from '../lib/jour.svelte';
  import MiniCourbe from './MiniCourbe.svelte';

  let { exercice, tendance }: { exercice: Exercice; tendance: Tendance } = $props();

  const libelle = $derived(
    tendance.mesure === 'unrm' ? 'Max estimé' : tendance.mesure === 'serie' ? 'Meilleure série' : 'Reps max',
  );
  const ecart = $derived(
    tendance.ecart4 !== undefined
      ? { v: tendance.ecart4, periode: '4 sem.', ref: tendance.serie4 }
      : tendance.ecart12 !== undefined
        ? { v: tendance.ecart12, periode: '12 sem.', ref: tendance.serie12 }
        : tendance.ecartDebut !== undefined
          ? { v: tendance.ecartDebut, periode: `depuis le ${formatDateCourte(tendance.premiere)}`, ref: tendance.serieDebut }
          : null,
  );
  /** Plus de 4 semaines sans le faire : la flèche ne voudrait plus rien dire. */
  const perime = $derived(ecartJours(tendance.derniere, jour.valeur) > 28);
  const sens = $derived(
    perime ? 'stable' : tendance.ecart4 !== undefined || tendance.ecart12 !== undefined || !ecart ? tendance.sens : Math.abs(ecart.v) < 0.25 ? 'stable' : ecart.v > 0 ? 'hausse' : 'baisse',
  );
  // Mesure « serie » : l'écart est en kg si la charge a changé, sinon en reps.
  const unite = $derived(
    tendance.mesure === 'reps' || (tendance.mesure === 'serie' && ecart?.ref?.charge === tendance.serie?.charge) ? 'reps' : 'kg',
  );
  const valeur = $derived(
    tendance.mesure === 'serie' && tendance.serie
      ? `${nombre(tendance.serie.charge, 2)} × ${tendance.serie.reps}`
      : nombre(tendance.actuel, tendance.mesure === 'reps' ? 0 : 1) + (tendance.mesure === 'reps' ? '' : ' kg'),
  );
  const texteEcart = $derived.by(() => {
    if (perime) return `Pas fait depuis le ${tendance.derniere.slice(0, 4) === jour.valeur.slice(0, 4) ? formatDateCourte(tendance.derniere) : formatDateAnnee(tendance.derniere)}`;
    if (!ecart) return `Première fois le ${formatDateCourte(tendance.premiere)}`;
    const depuis = ecart.periode.startsWith('depuis') ? ecart.periode : `sur ${ecart.periode}`;
    if (sens === 'stable') return `Stable ${depuis}`;
    const signe = ecart.v > 0 ? '+' : '−';
    return `${sens === 'hausse' ? '↑' : '↓'} ${signe}${nombre(Math.abs(ecart.v), unite === 'reps' ? 0 : tendance.mesure === 'unrm' ? 1 : 2)} ${unite === 'reps' && Math.abs(ecart.v) < 2 ? 'rep' : unite} ${depuis}`;
  });
</script>

<a class="element tendance" href={`#/progression/${exercice.id}`}>
  <span class="flex1 texte">
    <span class="gras nom">{exercice.nom}</span>
    <span class={['ecart', sens]}>{texteEcart}</span>
  </span>
  <span class={['courbe', sens]}><MiniCourbe points={tendance.points} largeur={72} /></span>
  <span class="valeur">
    <span class="chiffres gras">{valeur}</span>
    {#if tendance.mesure !== 'unrm'}<span class="petit gris">{libelle}</span>{/if}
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
    font-size: 1.15rem;
    font-weight: 500;
    color: var(--texte-2);
  }
  .ecart.hausse,
  .courbe.hausse {
    color: var(--hausse);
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
    font-size: 1.6rem;
    line-height: 1.1;
  }
  @media (max-width: 360px) {
    .courbe {
      display: none;
    }
  }
</style>
