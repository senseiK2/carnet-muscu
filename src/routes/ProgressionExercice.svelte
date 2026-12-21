<script lang="ts">
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { progressionExercice, sansMaxEstime } from '../lib/stats';
  import { recordsAffiches, seriesTravail, unRM, type Granularite, type RecordAffiche } from '../lib/calculs';
  import { formatDateCourte, horodatage } from '../lib/dates';
  import { kg, nombre, serieTexte } from '../lib/format';
  import { retour } from '../lib/router.svelte';
  import type { Exercice, Serie } from '../lib/types';
  import Graphique from '../components/Graphique.svelte';
  import Vignette from '../components/Vignette.svelte';
  import Icone from '../components/Icone.svelte';

  let { id }: { id: number } = $props();
  let granularite = $state<Granularite>('semaine');

  const exercice = live(() => () => db.exercices.get(id), undefined as Exercice | undefined);
  const prog = live(
    () => {
      const g = granularite;
      return () => progressionExercice(id, g);
    },
    undefined as Awaited<ReturnType<typeof progressionExercice>> | undefined,
  );
  const historique = live(
    () => async () => {
      const series = seriesTravail(await db.series.where('exerciceId').equals(id).toArray());
      const parSeance = new Map<number, Serie[]>();
      for (const s of series) {
        const l = parSeance.get(s.seanceId) ?? [];
        l.push(s);
        parSeance.set(s.seanceId, l);
      }
      const seances = await db.seances.bulkGet([...parSeance.keys()]);
      return seances
        .filter((s) => s !== undefined)
        .sort((a, b) => b.debut - a.debut)
        .slice(0, 12)
        .map((s) => ({ seance: s, series: parSeance.get(s.id!)!.sort((a, b) => a.ordre - b.ordre) }));
    },
    [] as { seance: import('../lib/types').Seance; series: Serie[] }[],
  );

  // Exercice au poids du corps (ou élastique) : on trace les répétitions max, pas 0 kg.
  const enReps = $derived.by(() => {
    const c = prog.valeur?.courbes;
    return !!c && (sansMaxEstime(exercice.valeur) || (c.chargeMax.length === 0 && c.repsMax.length > 0));
  });

  // Données alignées pour uPlot : une abscisse par période.
  const graphe = $derived.by(() => {
    const c = prog.valeur?.courbes;
    if (!c) return undefined;
    const sources = enReps
      ? [{ libelle: 'Reps max', couleur: '#4fd17a', points: c.repsMax, unite: 'reps' }]
      : [
          { libelle: 'Max estimé', couleur: '#5aa9ff', points: c.unRM, unite: 'kg' },
          { libelle: 'Charge max', couleur: '#4fd17a', points: c.chargeMax, unite: 'kg' },
        ];
    const dates = [...new Set(sources.flatMap((x) => x.points.map((p) => p.date)))].sort();
    return {
      x: dates.map((d) => horodatage(d, 12) / 1000),
      series: sources.map((x) => {
        const m = new Map(x.points.map((p) => [p.date, p.valeur]));
        return { libelle: x.libelle, couleur: x.couleur, unite: x.unite, valeurs: dates.map((d) => m.get(d) ?? null) };
      }),
      n: dates.length,
    };
  });

  const lignesRecords = live(
    () => async () => {
      const toutes = await db.series.where('exerciceId').equals(id).toArray();
      const e = await db.exercices.get(id);
      return recordsAffiches(toutes).filter((r) => !(sansMaxEstime(e) && r.type === 'unrm'));
    },
    [] as RecordAffiche[],
  );

  function valeurRecord(r: RecordAffiche, v: number) {
    return r.type === 'reps' ? `${v} reps` : `${kg(Math.round(v * 10) / 10)} kg`;
  }
</script>

<div class="page">
  <header class="entete">
    <button class="btn icone discret" aria-label="Retour" onclick={() => retour('/progression')}><Icone nom="retour" /></button>
    <h1>{exercice.valeur?.nom ?? 'Progression'}</h1>
  </header>

  {#if exercice.valeur}
    <div class="ligne entete-exo">
      <Vignette exercice={exercice.valeur} taille={64} />
      <div class="petit gris">
        {exercice.valeur.musclesPrincipaux.join(', ')}{exercice.valeur.musclesSecondaires.length ? ` (+ ${exercice.valeur.musclesSecondaires.join(', ')})` : ''}
        <br />{exercice.valeur.materiel} · {prog.valeur?.nb ?? 0} séries de travail
      </div>
    </div>
  {/if}

  <div class="segment">
    <button class={{ actif: granularite === 'semaine' }} onclick={() => (granularite = 'semaine')}>Semaine</button>
    <button class={{ actif: granularite === 'mois' }} onclick={() => (granularite = 'mois')}>Mois</button>
    <button class={{ actif: granularite === 'annee' }} onclick={() => (granularite = 'annee')}>Année</button>
  </div>

  <section class="carte graphe">
    {#if graphe && graphe.n > 0}
      {#key granularite + graphe.n}
        <Graphique
          x={graphe.x}
          format={granularite === 'semaine' ? 'jour' : granularite}
          series={graphe.series}
        />
      {/key}
      <p class="petit gris">
        Meilleure valeur par {granularite === 'annee' ? 'année' : granularite}. Touchez la courbe pour lire un point.
        {#if !enReps}Max estimé : la charge que vous pourriez soulever une seule fois, calculée à partir des séries de 1 à 10 reps.{/if}
      </p>
    {:else}
      <p class="vide">Pas encore de séries de travail pour cet exercice.</p>
    {/if}
  </section>

  {#if lignesRecords.valeur.length && prog.valeur}
    <section class="carte">
      <h2><Icone nom="trophee" taille={20} /> Records</h2>
      <ul class="liste records">
        {#each lignesRecords.valeur as r (r.type)}
          <li>
            <div class="ligne-record">
              <span class="flex1">{r.libelle}</span>
              <span class="chiffres gras">{valeurRecord(r, r.valeur)}</span>
            </div>
            <div class="petit gris">
              {r.type === 'unrm' ? `Avec ${serieTexte(r.serie.charge, r.serie.reps)} · ` : r.type.startsWith('rm') || r.type === 'charge' ? `${serieTexte(r.serie.charge, r.serie.reps)} · ` : ''}le {formatDateCourte(prog.valeur.dates.get(r.serie.seanceId) ?? '')}{r.precedent !== undefined ? ` · avant : ${valeurRecord(r, r.precedent)}` : ''}
            </div>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if historique.valeur.length}
    <section class="carte">
      <h2>Dernières séances</h2>
      <ul class="liste">
        {#each historique.valeur as h (h.seance.id)}
          {const meilleur = $derived(sansMaxEstime(exercice.valeur) ? 0 : Math.max(0, ...h.series.map((s) => unRM(s.charge, s.reps) ?? 0)))}
          <li class="hist">
            <a href={`#/seance/${h.seance.id}`}>{formatDateCourte(h.seance.date)}</a>
            <span class="flex1 chiffres">{h.series.map((s) => serieTexte(s.charge, s.reps)).join(' · ')}</span>
            {#if meilleur > 0}<span class="petit gris chiffres" title="Max estimé">≈ {nombre(meilleur, 1)} kg</span>{/if}
          </li>
        {/each}
      </ul>
    </section>
  {/if}
</div>

<style>
  .entete-exo {
    margin-bottom: 12px;
    align-items: center;
  }
  .graphe {
    margin-top: 12px;
    padding: 8px;
  }
  h2 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
  }
  .records li {
    padding: 10px 0;
  }
  .ligne-record {
    display: flex;
    gap: 10px;
    align-items: baseline;
  }
  .hist {
    display: flex;
    gap: 10px;
    padding: 10px 0;
    align-items: baseline;
  }
  .hist a {
    min-width: 64px;
  }
</style>
