<script lang="ts">
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { seriesParMuscleSemaines } from '../lib/stats';
  import { CIBLE_MAX, CIBLE_MIN, records, seriesTravail } from '../lib/calculs';
  import { ajouterJours, formatDateCourte } from '../lib/dates';
  import { kg, nombre } from '../lib/format';
  import { rechercher } from '../lib/recherche';
  import { MUSCLES, type Exercice, type Muscle } from '../lib/types';
  import Vignette from '../components/Vignette.svelte';
  import Icone from '../components/Icone.svelte';

  const NB_SEMAINES = 12;
  const semaines = live(() => () => seriesParMuscleSemaines(NB_SEMAINES), [] as Awaited<ReturnType<typeof seriesParMuscleSemaines>>);
  let indexSemaine = $state(0);
  const semaine = $derived(semaines.valeur[indexSemaine]);

  // Muscles affichés : les grands groupes, plus tout muscle travaillé cette semaine.
  const PRINCIPAUX: Muscle[] = ['Pectoraux', 'Épaules', 'Triceps', 'Dorsaux', 'Haut du dos', 'Biceps', 'Quadriceps', 'Ischios', 'Fessiers', 'Mollets', 'Abdos'];
  const muscles = $derived(MUSCLES.filter((m) => PRINCIPAUX.includes(m) || (semaine?.muscles.get(m) ?? 0) > 0));
  const ECHELLE = 26;

  const exercices = live(
    () => async () => {
      const [series, exos] = await Promise.all([db.series.toArray(), db.exercices.toArray()]);
      const parExo = new Map<number, typeof series>();
      for (const s of seriesTravail(series)) {
        const l = parExo.get(s.exerciceId) ?? [];
        l.push(s);
        parExo.set(s.exerciceId, l);
      }
      return exos
        .filter((e) => parExo.has(e.id!))
        .map((e) => {
          const l = parExo.get(e.id!)!;
          return { exercice: e, nb: l.length, unRM: records(l).get('unrm')?.valeur, derniere: Math.max(...l.map((s) => s.faiteA)) };
        })
        .sort((a, b) => b.derniere - a.derniere);
    },
    [] as { exercice: Exercice; nb: number; unRM?: number; derniere: number }[],
  );
  let requete = $state('');
  const filtres = $derived(rechercher(exercices.valeur, requete, (x) => x.exercice.nom));

  function couleur(v: number) {
    return v >= CIBLE_MIN && v <= CIBLE_MAX ? 'var(--accent)' : v > CIBLE_MAX ? 'var(--orange)' : 'var(--bleu)';
  }
</script>

<div class="page">
  <header class="entete"><h1>Progrès</h1></header>

  <section class="carte">
    <div class="ligne">
      <button class="btn icone" aria-label="Semaine précédente" disabled={indexSemaine >= NB_SEMAINES - 1} onclick={() => indexSemaine++}><Icone nom="retour" /></button>
      <div class="flex1 centre">
        <div class="gras">Séries effectives par muscle</div>
        {#if semaine}
          <div class="petit gris">
            {indexSemaine === 0 ? 'Cette semaine' : indexSemaine === 1 ? 'Semaine dernière' : `Semaine du ${formatDateCourte(semaine.semaine)}`}
            · {formatDateCourte(semaine.semaine)} → {formatDateCourte(ajouterJours(semaine.semaine, 6))}
          </div>
        {/if}
      </div>
      <button class="btn icone" aria-label="Semaine suivante" disabled={indexSemaine === 0} onclick={() => indexSemaine--}><span class="miroir"><Icone nom="retour" /></span></button>
    </div>

    {#if semaine}
      <div class="barres">
        {#each muscles as m (m)}
          {const v = $derived(semaine.muscles.get(m) ?? 0)}
          <div class="barre">
            <span class="nom petit">{m}</span>
            <div class="piste">
              <div class="cible" style:left={`${(CIBLE_MIN / ECHELLE) * 100}%`} style:width={`${((CIBLE_MAX - CIBLE_MIN) / ECHELLE) * 100}%`}></div>
              <div class="rempli" style:width={`${Math.min(100, (v / ECHELLE) * 100)}%`} style:background={couleur(v)}></div>
            </div>
            <span class="val chiffres petit">{nombre(v, 1)}</span>
          </div>
        {/each}
      </div>
      <p class="petit gris legende">
        Zone cible : {CIBLE_MIN} à {CIBLE_MAX} séries par semaine (bande claire). 1 série par muscle principal, ½ par muscle secondaire,
        échauffements exclus.
      </p>
    {/if}
  </section>

  <h2 class="titre-section">Par exercice</h2>
  {#if exercices.valeur.length > 6}
    <input type="search" placeholder="Rechercher un exercice" bind:value={requete} />
  {/if}
  <ul class="liste carte exos">
    {#each filtres as x (x.exercice.id)}
      <li>
        <a class="element" href={`#/progression/${x.exercice.id}`}>
          <Vignette exercice={x.exercice} taille={44} />
          <span class="flex1">
            <span class="gras">{x.exercice.nom}</span>
            <span class="petit gris" style="display:block">{x.nb} série{x.nb > 1 ? 's' : ''} de travail</span>
          </span>
          {#if x.unRM}<span class="chiffres gras">{kg(Math.round(x.unRM * 10) / 10)} <span class="petit gris">1RM</span></span>{/if}
        </a>
      </li>
    {:else}
      <li class="vide">Les courbes apparaîtront après vos premières séries.</li>
    {/each}
  </ul>
</div>

<style>
  .miroir {
    display: inline-flex;
    transform: scaleX(-1);
  }
  .barres {
    margin-top: 12px;
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .barre {
    display: grid;
    grid-template-columns: 92px 1fr 36px;
    align-items: center;
    gap: 8px;
  }
  .nom {
    color: var(--texte-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .piste {
    position: relative;
    height: 18px;
    border-radius: 9px;
    background: var(--fond-2);
    overflow: hidden;
  }
  .cible {
    position: absolute;
    top: 0;
    bottom: 0;
    background: color-mix(in srgb, var(--accent) 18%, transparent);
  }
  .rempli {
    position: relative;
    height: 100%;
    border-radius: 9px;
    opacity: 0.9;
  }
  .val {
    text-align: right;
    font-weight: 700;
  }
  .legende {
    margin-top: 10px;
  }
  .titre-section {
    margin: 18px 0 8px;
    font-size: 1rem;
    color: var(--texte-2);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .exos {
    padding: 0 10px;
    margin-top: 8px;
  }
</style>
