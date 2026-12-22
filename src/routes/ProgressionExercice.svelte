<script lang="ts">
  import { db, enSecondes } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { basculerEpingle, lireEpingles, progressionExercice, sansMaxEstime } from '../lib/stats';
  import { recordsAffiches, seriesTexte, niveau, seriesPleines, seriesTravail, type Granularite, type RecordAffiche } from '../lib/calculs';
  import { ajouterJours, dateLocale, formatDateAnnee, formatDateCourte, horodatage } from '../lib/dates';
  import { kg, nombre, serieTexte } from '../lib/format';
  import { toasts } from '../lib/toast.svelte';
  import { retour } from '../lib/router.svelte';
  import type { Exercice, Serie } from '../lib/types';
  import Graphique from '../components/Graphique.svelte';
  import Charge from '../components/Charge.svelte';
  import Vignette from '../components/Vignette.svelte';
  import Icone from '../components/Icone.svelte';

  let { id }: { id: number } = $props();
  // Période affichée ; la granularité suit : semaine jusqu'à un an, mois au-delà.
  let periode = $state<'3m' | '1a' | 'tout'>('1a');
  let aide = $state(false);
  let voirTout = $state(false);

  const exercice = live(() => () => db.exercices.get(id), undefined as Exercice | undefined);
  const premiere = live(
    () => async () => {
      const dates = (await db.seances.bulkGet([...new Set((await db.series.where('exerciceId').equals(id).toArray()).map((s) => s.seanceId))]))
        .filter((s) => s !== undefined)
        .map((s) => s.date)
        .sort();
      return dates[0];
    },
    undefined as string | undefined,
  );
  const debutPeriode = $derived(periode === '3m' ? ajouterJours(dateLocale(), -91) : periode === '1a' ? ajouterJours(dateLocale(), -365) : '');
  const granularite = $derived<Granularite>(periode === 'tout' && premiere.valeur && premiere.valeur < ajouterJours(dateLocale(), -365) ? 'mois' : 'semaine');
  const prog = live(
    () => {
      const g = granularite;
      return () => progressionExercice(id, g);
    },
    undefined as Awaited<ReturnType<typeof progressionExercice>> | undefined,
  );
  const epingles = live(() => () => lireEpingles(), [] as number[]);
  const epingle = $derived(epingles.valeur.includes(id));
  async function epingler() {
    const oui = await basculerEpingle(id);
    toasts.afficher(oui ? 'Épinglé sur l’accueil' : 'Retiré de l’accueil');
  }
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
        .map((s) => ({ seance: s, series: parSeance.get(s.id!)!.sort((a, b) => a.ordre - b.ordre) }));
    },
    [] as { seance: import('../lib/types').Seance; series: Serie[] }[],
  );

  // Exercice au poids du corps (ou élastique) : on trace les répétitions max, pas 0 kg ;
  // au poids du corps, le lest a sa propre courbe.
  const enReps = $derived.by(() => {
    const c = prog.valeur?.courbes;
    return !!c && (exercice.valeur?.materiel === 'Élastique' || exercice.valeur?.materiel === 'Poids du corps' || (c.chargeMax.length === 0 && c.repsMax.length > 0));
  });
  const temps = $derived(enSecondes(exercice.valeur));
  const auPoidsDuCorps = $derived(exercice.valeur?.materiel === 'Poids du corps');

  type Source = { libelle: string; couleur: string; points: { date: string; valeur: number }[]; unite: string };
  function aligner(sources: Source[]) {
    const dans = (d: string) => d >= debutPeriode;
    const dates = [...new Set(sources.flatMap((x) => x.points.map((p) => p.date)))].filter(dans).sort();
    return {
      x: dates.map((d) => horodatage(d, 12) / 1000),
      series: sources.map((x) => {
        const m = new Map(x.points.map((p) => [p.date, p.valeur]));
        return { libelle: x.libelle, couleur: x.couleur, unite: x.unite, valeurs: dates.map((d) => m.get(d) ?? null) };
      }),
      n: dates.length,
    };
  }

  // Données alignées pour uPlot : une abscisse par période.
  const graphe = $derived.by(() => {
    const c = prog.valeur?.courbes;
    if (!c) return undefined;
    return aligner(
      enReps
        ? [{ libelle: 'Reps max', couleur: 'var(--accent)', points: c.repsMax, unite: 'reps' }]
        : [
            ...(sansMaxEstime(exercice.valeur) ? [] : [{ libelle: 'Max estimé', couleur: 'var(--bleu)', points: c.unRM, unite: 'kg' }]),
            { libelle: 'Charge max', couleur: 'var(--accent)', points: c.chargeMax, unite: 'kg' },
          ],
    );
  });
  const grapheLest = $derived.by(() => {
    const c = prog.valeur?.courbes;
    if (!c || !auPoidsDuCorps || c.chargeMax.length === 0) return undefined;
    return aligner([{ libelle: 'Lest max', couleur: 'var(--orange)', points: c.chargeMax, unite: 'kg' }]);
  });
  const formatGraphe = $derived(granularite === 'semaine' ? 'jour' : granularite);

  const lignesRecords = live(
    () => async () => {
      const toutes = await db.series.where('exerciceId').equals(id).toArray();
      const e = await db.exercices.get(id);
      const pdc = e?.materiel === 'Poids du corps';
      return recordsAffiches(toutes)
        .filter((r) => !(sansMaxEstime(e) && r.type === 'unrm'))
        .map((r) => (pdc ? { ...r, libelle: r.type === 'charge' ? 'Lest max' : r.libelle.replace('Meilleure charge', 'Meilleur lest') } : r));
    },
    [] as RecordAffiche[],
  );

  /** Chemin parcouru : meilleure série de la première séance, comparée au record. */
  const depuis = $derived.by(() => {
    const l = historique.valeur;
    if (l.length < 3 || !vedette) return '';
    const premiere = seriesPleines(l[l.length - 1].series).reduce<Serie | undefined>((m, s) => (!m || niveau(s) > niveau(m) ? s : m), undefined);
    if (!premiere) return '';
    const kilos = vedette.serie.charge - premiere.charge;
    const reps = vedette.serie.reps - premiere.reps;
    const gain = kilos > 0 ? `+${kg(kilos)} kg` : kilos === 0 && reps > 0 ? `+${reps} ${temps ? 's' : `rep${reps > 1 ? 's' : ''}`}` : '';
    return gain && `${gain} depuis le ${formatDateAnnee(l[l.length - 1].seance.date)}`;
  });

  /** Record dessiné : la charge la plus lourde, sinon le plus de reps. */
  const vedette = $derived(prog.valeur && (lignesRecords.valeur.find((r) => r.type === 'charge') ?? lignesRecords.valeur.find((r) => r.type === 'reps')));

  /** Max estimé au dixième ; charges réelles exactes (31,25 kg). */
  function valeurRecord(r: RecordAffiche, v: number) {
    return r.type === 'reps' ? `${v} ${temps ? 's' : 'reps'}` : r.type === 'unrm' ? `${nombre(v, 1)} kg` : `${kg(v)} kg`;
  }
  const visibles = $derived(voirTout ? historique.valeur : historique.valeur.slice(0, 12));
</script>

<div class="page">
  <header class="entete">
    <button class="btn icone discret" aria-label="Retour" onclick={() => retour('/progression')}><Icone nom="retour" /></button>
    <span class="flex1"></span>
    <button class={['btn icone discret etoile', { epingle }]} aria-pressed={epingle} aria-label={epingle ? 'Retirer de l’accueil' : 'Épingler sur l’accueil'} onclick={epingler}>
      {epingle ? '★' : '☆'}
    </button>
  </header>

  {#if exercice.valeur}
    <div class="ligne entete-exo">
      <div class="flex1">
        <h1>{exercice.valeur.nom}</h1>
        <div class="gris">
        {exercice.valeur.musclesPrincipaux.join(', ')}{exercice.valeur.musclesSecondaires.length ? ` (+ ${exercice.valeur.musclesSecondaires.join(', ')})` : ''}
        <br />{exercice.valeur.materiel}, {prog.valeur?.nb ?? 0} séries
          {#if depuis}<br /><strong class="vert">{depuis}</strong>{/if}
        </div>
      </div>
      <Vignette exercice={exercice.valeur} taille={64} />
    </div>
    {#if vedette}
      <Charge charge={vedette.serie.charge} reps={vedette.serie.reps} materiel={exercice.valeur.materiel} entiere />
      <div class="legende">
        <strong>{vedette.libelle}, {serieTexte(vedette.serie.charge, vedette.serie.reps, temps)}</strong>
        <span class="gris">{formatDateAnnee(prog.valeur?.dates.get(vedette.serie.seanceId) ?? '')}</span>
      </div>
    {/if}
  {/if}

  <div class="segment">
    <button class={{ actif: periode === '3m' }} onclick={() => (periode = '3m')}>3 mois</button>
    <button class={{ actif: periode === '1a' }} onclick={() => (periode = '1a')}>1 an</button>
    <button class={{ actif: periode === 'tout' }} onclick={() => (periode = 'tout')}>Tout</button>
  </div>

  <section class="carte graphe">
    {#if graphe && graphe.n > 0}
      {#key periode + granularite + graphe.n}
        <Graphique x={graphe.x} format={formatGraphe} series={graphe.series} />
      {/key}
      <div class="ligne pied-graphe">
        <span class="flex1 petit gris">Meilleure valeur par {granularite}</span>
        <button class="btn icone discret" aria-label="Explications" aria-expanded={aide} onclick={() => (aide = !aide)}><Icone nom="aide" taille={20} /></button>
      </div>
      {#if aide}
        <p class="petit gris">
          Touche la courbe pour lire un point.
          {#if !enReps && !sansMaxEstime(exercice.valeur)}Max estimé : sert à comparer tes séries entre elles, à partir de celles de 1 à 10 reps. Ce n’est pas une charge à tenter.{/if}
          {#if auPoidsDuCorps}Les reps comptent les séries sans lest ; le lest a sa courbe à part.{/if}
        </p>
      {/if}
    {:else}
      <p class="vide">{prog.valeur?.nb ? 'Aucune série sur cette période.' : 'Pas encore de séries de travail pour cet exercice.'}</p>
    {/if}
  </section>

  {#if grapheLest && grapheLest.n > 0}
    <section class="carte graphe">
      <h2>Lest max</h2>
      {#key periode + granularite + grapheLest.n}
        <Graphique x={grapheLest.x} format={formatGraphe} series={grapheLest.series} />
      {/key}
    </section>
  {/if}

  {#if lignesRecords.valeur.length && prog.valeur}
    <section class="carte">
      <h2>Records</h2>
      <ul class="liste records">
        {#each lignesRecords.valeur as r (r.type)}
          <li>
            <div class="ligne-record">
              <span class="flex1">{r.libelle}</span>
              <strong class="valeur">{valeurRecord(r, r.valeur)}</strong>
            </div>
            <div class="petit gris">
              {r.type === 'unrm' ? `Avec ${serieTexte(r.serie.charge, r.serie.reps)}, ` : r.type.startsWith('rm') || r.type === 'charge' ? `${serieTexte(r.serie.charge, r.serie.reps)}, ` : ''}le {formatDateAnnee(prog.valeur.dates.get(r.serie.seanceId) ?? '')}{r.precedent !== undefined ? `, avant ${valeurRecord(r, r.precedent)}` : ''}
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
        {#each visibles as h (h.seance.id)}
          <li>
            <a class="hist" href={`#/resume/${h.seance.id}`}>
              <span class="date">{h.seance.date.slice(0, 4) === dateLocale().slice(0, 4) ? formatDateCourte(h.seance.date) : formatDateAnnee(h.seance.date)}</span>
              <span class="flex1 chiffres">{seriesTexte(h.series, kg, temps)}</span>
            </a>
          </li>
        {/each}
      </ul>
      {#if historique.valeur.length > 12 && !voirTout}
        <button class="btn bloc discret" onclick={() => (voirTout = true)}>Voir les {historique.valeur.length} séances</button>
      {/if}
    </section>
  {/if}
</div>

<style>
  .entete-exo {
    margin-bottom: 12px;
    align-items: flex-start;
    gap: 16px;
  }
  .entete-exo h1 {
    font-size: 2.8rem;
    margin-bottom: 4px;
  }
  .legende {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    padding: 8px 0 12px;
  }
  .valeur {
    font-size: 1.6rem;
    line-height: 1.1;
  }
  .graphe {
    margin-top: 12px;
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
    padding: 12px 0;
    align-items: baseline;
    color: inherit;
    text-decoration: none;
  }
  .hist .date {
    min-width: 72px;
    color: var(--gris);
  }
  .pied-graphe {
    margin-top: 2px;
  }
  .vert {
    color: var(--hausse);
  }
  .etoile {
    font-size: 1.8rem;
    color: var(--gris);
  }
  .etoile.epingle {
    color: var(--or);
  }
</style>
