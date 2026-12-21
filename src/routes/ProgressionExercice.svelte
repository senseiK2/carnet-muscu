<script lang="ts">
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { progressionExercice } from '../lib/stats';
  import { REPS_RECORDS, seriesTravail, unRM, type Granularite, type TypeRecord } from '../lib/calculs';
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

  // Données alignées pour uPlot : une abscisse par période.
  const graphe = $derived.by(() => {
    const c = prog.valeur?.courbes;
    if (!c) return undefined;
    const dates = [...new Set([...c.chargeMax.map((p) => p.date), ...c.unRM.map((p) => p.date)])].sort();
    const ch = new Map(c.chargeMax.map((p) => [p.date, p.valeur]));
    const rm = new Map(c.unRM.map((p) => [p.date, p.valeur]));
    return {
      x: dates.map((d) => horodatage(d, 12) / 1000),
      charge: dates.map((d) => ch.get(d) ?? null),
      unRM: dates.map((d) => rm.get(d) ?? null),
      n: dates.length,
    };
  });

  const LIGNES_RECORDS: TypeRecord[] = ['charge', 'unrm', ...REPS_RECORDS.map((n) => `rm${n}` as TypeRecord), 'reps'];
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
          series={[
            { libelle: '1RM estimé', couleur: '#5aa9ff', valeurs: graphe.unRM },
            { libelle: 'Charge max', couleur: '#4fd17a', valeurs: graphe.charge },
          ]}
        />
      {/key}
      <p class="petit gris">Meilleure valeur par {granularite === 'annee' ? 'année' : granularite}. 1RM estimé (Epley) sur les séries de 1 à 10 reps.</p>
    {:else}
      <p class="vide">Pas encore de séries de travail pour cet exercice.</p>
    {/if}
  </section>

  {#if prog.valeur && prog.valeur.records.size}
    <section class="carte">
      <h2><Icone nom="trophee" taille={20} /> Records</h2>
      <table class="records">
        <tbody>
          {#each LIGNES_RECORDS as t (t)}
            {const r = $derived(prog.valeur.records.get(t))}
            {#if r}
              <tr>
                <td>{r.libelle}</td>
                <td class="chiffres gras">{t === 'reps' ? `${r.valeur} reps` : `${kg(Math.round(r.valeur * 10) / 10)} kg`}</td>
                <td class="petit gris">{serieTexte(r.serie.charge, r.serie.reps)} · {formatDateCourte(prog.valeur.dates.get(r.serie.seanceId) ?? '')}</td>
              </tr>
            {/if}
          {/each}
        </tbody>
      </table>
    </section>
  {/if}

  {#if historique.valeur.length}
    <section class="carte">
      <h2>Dernières séances</h2>
      <ul class="liste">
        {#each historique.valeur as h (h.seance.id)}
          {const meilleur = $derived(Math.max(0, ...h.series.map((s) => unRM(s.charge, s.reps) ?? 0)))}
          <li class="hist">
            <a href={`#/seance/${h.seance.id}`}>{formatDateCourte(h.seance.date)}</a>
            <span class="flex1 chiffres">{h.series.map((s) => serieTexte(s.charge, s.reps)).join(' · ')}</span>
            {#if meilleur > 0}<span class="petit gris chiffres">{nombre(meilleur, 1)}</span>{/if}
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
  .records {
    width: 100%;
    border-collapse: collapse;
  }
  .records td {
    padding: 8px 4px;
    border-top: 1px solid var(--bord);
    vertical-align: top;
  }
  .records tr:first-child td {
    border-top: 0;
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
