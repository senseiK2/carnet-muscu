<script lang="ts">
  // « Comment on le fait ? » : départ et arrivée en photo, la consigne, ta note et tes dernières
  // séances, sans quitter l'écran.
  import { db } from '../lib/db';
  import consignes from '../data/consignes.json';
  import { enSecondes } from '../lib/db';
  import { recordsAffiches, seriesTexte } from '../lib/calculs';
  import { dateLocale, formatDateAnnee, formatDateCourte } from '../lib/dates';
  import { kg, serieTexte } from '../lib/format';
  import { live } from '../lib/live.svelte';
  import { passagesExercice, type PassageExercice } from '../lib/seance';
  import type { Exercice } from '../lib/types';
  import Vignette from './Vignette.svelte';

  let { exercice, passages, onfermer }: { exercice: Exercice; passages?: PassageExercice[]; onfermer: () => void } = $props();
  const liste = (l: string[]) => l.join(', ').toLowerCase();

  const consigne = $derived(exercice.source ? (consignes as Record<string, string>)[exercice.source] : undefined);
  const lus = live(() => {
    const id = exercice.id!;
    return () => (passages ? passages : passagesExercice(id, Infinity));
  }, [] as PassageExercice[]);
  const dernieres = $derived(lus.valeur.slice(-4).reverse());
  const record = $derived(recordsAffiches(lus.valeur.flatMap((p) => p.series)).find((r) => r.type === 'charge' || r.type === 'reps'));
  const temps = $derived(enSecondes(exercice));
  const jour = (d: string) => (d.slice(0, 4) === dateLocale().slice(0, 4) ? formatDateCourte(d) : formatDateAnnee(d));

  async function noter(e: Event) {
    const note = (e.currentTarget as HTMLInputElement).value.trim();
    await db.exercices.update(exercice.id!, { note: note || undefined });
  }
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && onfermer()} />
<div class="fond" role="presentation" onclick={onfermer}></div>
<div class="fiche-exo" role="dialog" aria-modal="true" aria-labelledby="titre-fiche">
  <div class="defile">
    <h2 id="titre-fiche">{exercice.nom}</h2>
    {#if exercice.photo || exercice.image}
      <div class={['photos', { deux: !exercice.photo && exercice.image }]}>
        <Vignette {exercice} grand />
        {#if !exercice.photo && exercice.image}
          <img src={`${import.meta.env.BASE_URL}exercices/${exercice.image.replace('.webp', '-2.webp')}`} alt="" onerror={(e) => (e.currentTarget as HTMLElement).remove()} />
        {/if}
      </div>
    {:else}
      <p class="gris">Pas de photo. Tu peux en ajouter une dans Plus, Exercices.</p>
    {/if}
    {#if consigne}<p class="lecture">{consigne}</p>{/if}
    <label class="champ">
      <span>Ta note, rappelée à chaque séance</span>
      <input type="text" value={exercice.note ?? ''} placeholder="Siège cran 4, prise large…" maxlength="80" enterkeyhint="done" onchange={noter} onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
    </label>
    <dl>
      {#if exercice.musclesPrincipaux.length}<div><dt>Travaille</dt><dd>{liste(exercice.musclesPrincipaux)}</dd></div>{/if}
      {#if exercice.musclesSecondaires.length}<div><dt>Un peu aussi</dt><dd>{liste(exercice.musclesSecondaires)}</dd></div>{/if}
      {#if record}<div><dt>Record</dt><dd class="or">{serieTexte(record.serie.charge, record.serie.reps, temps)}</dd></div>{/if}
      {#each dernieres as p (p.seanceId)}
        <div><dt>{jour(p.date)}</dt><dd>{seriesTexte(p.series.filter((s) => !s.echauffement), kg, temps) || 'échauffement seul'}</dd></div>
      {/each}
    </dl>
  </div>
  <button class="btn bloc grand" onclick={onfermer}>Fermer</button>
</div>

<style>
  .fond {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: rgb(0 0 0 / 0.5);
  }
  .fiche-exo {
    position: fixed;
    inset: auto 0 0;
    z-index: 61;
    max-width: 720px;
    max-height: calc(100dvh - var(--haut) - 12px);
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin: 0 auto;
    padding: 18px calc(var(--droite) + 16px) calc(var(--bas) + 16px) calc(var(--gauche) + 16px);
    border-radius: var(--rayon) var(--rayon) 0 0;
    background: var(--carte);
  }
  .defile {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .photos.deux {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  .photos img {
    width: 100%;
    aspect-ratio: 4 / 3;
    border-radius: var(--rayon);
    object-fit: cover;
  }
  .photos.deux :global(.vignette) {
    object-fit: cover;
  }
  .or {
    color: var(--or);
  }
  h2 {
    margin-bottom: 12px;
    font-size: 2rem;
    line-height: 1.05;
  }
  dl {
    margin: 10px 0 0;
  }
  dl div {
    display: flex;
    gap: 12px;
    padding: 4px 0;
  }
  dt {
    flex: none;
    width: 92px;
    color: var(--gris);
  }
  dd {
    margin: 0;
    font-weight: 600;
  }
</style>
