<script lang="ts">
  import { tick } from 'svelte';
  import { db, estIsolation } from '../lib/db';
  import { garder, retrouverPosition } from '../lib/router.svelte';
  import { live } from '../lib/live.svelte';
  import { seriesParMuscleSemaines } from '../lib/stats';
  import { CIBLE_MAX, CIBLE_MIN, EFFET_MIN, EXCES, tendance, type Tendance } from '../lib/calculs';
  import { ajouterJours, formatDateCourte } from '../lib/dates';
  import { nombre } from '../lib/format';
  import { rechercher } from '../lib/recherche';
  import { MUSCLES, type Exercice, type Muscle } from '../lib/types';
  import Icone from '../components/Icone.svelte';
  import LigneTendance from '../components/LigneTendance.svelte';

  // Un an d'historique de séries par muscle.
  const NB_SEMAINES = 52;
  const semaines = live(() => () => seriesParMuscleSemaines(NB_SEMAINES), [] as Awaited<ReturnType<typeof seriesParMuscleSemaines>>);
  // Semaine affichée : la courante si elle a déjà des séries, sinon la précédente (complète).
  let indexChoisi = $state<number | null>(null);
  const indexSemaine = $derived(indexChoisi ?? ((semaines.valeur[0]?.muscles.size ?? 0) > 0 ? 0 : 1));
  const semaine = $derived(semaines.valeur[indexSemaine]);
  // Vue « Moyenne 4 sem. » : 4 semaines complètes, jamais celle en cours (elle ferait baisser la moyenne).
  let moyenne = $state(false);
  const indexMoyenne = $derived(Math.max(1, indexSemaine));
  /** Semaine la plus ancienne qui a des séries. */
  const derniereRemplie = $derived(semaines.valeur.findLastIndex((x) => x.muscles.size > 0));
  const nbMoyenne = $derived(Math.min(4, Math.max(1, derniereRemplie - indexMoyenne + 1)));
  const valeurs = $derived.by(() => {
    if (!moyenne) return semaine?.muscles ?? new Map<Muscle, number>();
    // Les premières semaines, on ne divise pas par des semaines d'avant l'appli.
    const l = semaines.valeur.slice(indexMoyenne, indexMoyenne + 4).slice(0, Math.max(1, derniereRemplie - indexMoyenne + 1));
    const m = new Map<Muscle, number>();
    for (const x of l) for (const [k, v] of x.muscles) m.set(k, (m.get(k) ?? 0) + v / l.length);
    return m;
  });
  const toutAZero = $derived(semaines.valeur.length > 0 && semaines.valeur.every((x) => x.muscles.size === 0));
  let ouvert = $state(false);
  let aide = $state(false);
  let aideMax = $state(false);

  // Muscles affichés : les grands groupes, plus tout muscle travaillé cette semaine.
  const PRINCIPAUX: Muscle[] = ['Pectoraux', 'Épaules', 'Triceps', 'Dorsaux', 'Haut du dos', 'Biceps', 'Quadriceps', 'Ischios', 'Fessiers', 'Mollets', 'Abdos'];
  const muscles = $derived(MUSCLES.filter((m) => PRINCIPAUX.includes(m) || (valeurs.get(m) ?? 0) > 0));
  const ECHELLE = 26;

  const exercices = live(
    () => async () => {
      const [series, exos, seances] = await Promise.all([db.series.toArray(), db.exercices.toArray(), db.seances.toArray()]);
      const dates = new Map(seances.map((x) => [x.id!, x.date]));
      const parExo = new Map<number, typeof series>();
      for (const s of series) {
        const l = parExo.get(s.exerciceId) ?? [];
        l.push(s);
        parExo.set(s.exerciceId, l);
      }
      const res: { exercice: Exercice; tendance: Tendance }[] = [];
      for (const e of exos) {
        const l = parExo.get(e.id!);
        if (!l) continue;
        const t = tendance(l, dates, { materiel: e.materiel, isolation: estIsolation(e) });
        if (t) res.push({ exercice: e, tendance: t });
      }
      return res.sort((a, b) => (a.tendance.derniere < b.tendance.derniere ? 1 : a.tendance.derniere > b.tendance.derniere ? -1 : 0));
    },
    [] as { exercice: Exercice; tendance: Tendance }[],
  );
  let requete = $state(garder('progres', { onglet: 'exercices', requete: '' }).requete);
  const filtres = $derived(rechercher(exercices.valeur, requete, (x) => x.exercice.nom));

  /** « Épaules » réunit trois parties (avant, côté, arrière) : un total élevé n'y est pas un excès. */
  function couleur(v: number, muscle: string) {
    return v > EXCES && muscle !== 'Épaules' ? 'var(--orange)' : v >= CIBLE_MIN ? 'var(--texte)' : v >= EFFET_MIN ? 'var(--gris)' : 'var(--bord-champ)';
  }

  const garde = garder('progres', { onglet: 'exercices' as 'exercices' | 'muscles', requete: '' });
  let onglet = $state(garde.onglet);
  $effect(() => void Object.assign(garde, { onglet, requete }));
  $effect(() => {
    if (exercices.pret) void tick().then(retrouverPosition);
  });
</script>

<div class="page">
  <header class="entete"><h1>Progrès</h1></header>

  <div class="segment onglets">
    <button class={{ actif: onglet === 'exercices' }} onclick={() => (onglet = 'exercices')}>Exercices</button>
    <button class={{ actif: onglet === 'muscles' }} onclick={() => (onglet = 'muscles')}>Muscles</button>
  </div>

  {#if onglet === 'exercices'}
  <p class="gris intro">
    Max estimé sauf mention, comparé aux 4 semaines d’avant.
    <button class="aide-btn" aria-label="Qu’est-ce que le max estimé ?" aria-expanded={aideMax} onclick={() => (aideMax = !aideMax)}>?</button>
  </p>
  {#if aideMax}
    <p class="lecture explication">
      Le <strong>max estimé</strong> est la charge que tu pourrais soulever une seule fois, calculée avec tes séries de 1 à 10 reps. Il est donc plus haut que ce que
      tu as vraiment soulevé : 20 kg × 10 donne environ 26,7 kg. Il sert à comparer tes séries entre elles, ce n’est pas une charge à tenter.
    </p>
  {/if}
  {#if exercices.valeur.length > 6}
    <input type="search" placeholder="Rechercher un exercice" bind:value={requete} />
  {/if}
  <ul class="liste exos">
    {#each filtres as x (x.exercice.id)}
      <li><LigneTendance exercice={x.exercice} tendance={x.tendance} /></li>
    {:else}
      <li class="vide">{requete ? 'Aucun exercice trouvé.' : 'Les tendances apparaîtront après tes premières séries.'}</li>
    {/each}
  </ul>

  {:else}
  <section class="carte">
    {#if toutAZero && !ouvert}
      <button class="btn bloc discret" onclick={() => (ouvert = true)}>Aucune série sur l’année : afficher quand même</button>
    {:else}
      <div class="ligne">
        <button class="btn icone" aria-label="Semaine précédente" disabled={indexSemaine >= NB_SEMAINES - 1} onclick={() => (indexChoisi = (moyenne ? indexMoyenne : indexSemaine) + 1)}><Icone nom="retour" /></button>
        <div class="flex1 centre">
          <div class="gras">
            Séries par muscle
            <button class="aide-btn" aria-label="Comment les séries sont comptées ?" aria-expanded={aide} onclick={() => (aide = !aide)}>?</button>
          </div>
          {#if semaine}
            <div class="petit gris">
              {#if moyenne}
                Moyenne du {formatDateCourte(semaines.valeur[Math.min(indexMoyenne + nbMoyenne - 1, semaines.valeur.length - 1)].semaine)} au {formatDateCourte(ajouterJours(semaines.valeur[indexMoyenne].semaine, 6))}
              {:else}
                {indexSemaine === 0 ? 'Cette semaine' : indexSemaine === 1 ? 'Semaine dernière' : `Semaine du ${formatDateCourte(semaine.semaine)}`}
              {/if}
            </div>
          {/if}
        </div>
        <button class="btn icone" aria-label="Semaine suivante" disabled={indexSemaine <= (moyenne ? 1 : 0)} onclick={() => (indexChoisi = indexSemaine - 1)}><span class="miroir"><Icone nom="retour" /></span></button>
      </div>
      {#if aide}
        <p class="lecture explication">
          Une série compte pour 1 pour chaque muscle <strong>principal</strong> de l’exercice et pour ½ pour chaque muscle <strong>secondaire</strong>.
          Exemple : une série de développé couché = 1 pour les pectoraux, ½ pour les triceps et les épaules. Les échauffements ne comptent pas, et une dégressive compte avec sa série.
        </p>
      {/if}

      <div class="segment vue">
        <button class={{ actif: !moyenne }} onclick={() => (moyenne = false)}>Semaine</button>
        <button class={{ actif: moyenne }} onclick={() => (moyenne = true)}>Moyenne 4 sem.</button>
      </div>
      {#if semaine}
        <div class="barres">
          {#each muscles as m (m)}
            {const v = $derived(valeurs.get(m) ?? 0)}
            <div class="barre">
              <span class="nom petit">{m}</span>
              <div class="piste">
                <div class="cible" style:left={`${(CIBLE_MIN / ECHELLE) * 100}%`} style:width={`${((CIBLE_MAX - CIBLE_MIN) / ECHELLE) * 100}%`}></div>
                <div class="rempli" style:width={`${Math.min(100, (v / ECHELLE) * 100)}%`} style:background={couleur(v, m)}></div>
              </div>
              <span class="val chiffres">{nombre(v, 1)}</span>
            </div>
          {/each}
        </div>
        <p class="gris legende">Dès {EFFET_MIN} séries par semaine, un muscle progresse. Bande brune : {CIBLE_MIN} à {CIBLE_MAX}, le repère courant. Au-delà, chaque série rapporte moins. « Épaules » réunit l’avant, le côté et l’arrière : son total est toujours plus haut.</p>
      {/if}
    {/if}
  </section>
  {/if}
</div>

<style>
  .intro {
    margin: 0 0 8px;
  }
  .aide-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    margin-left: 4px;
    border-radius: 50%;
    border: 1px solid var(--bord);
    background: var(--fond-2);
    color: var(--texte-2);
    font-weight: 800;
    vertical-align: middle;
    position: relative;
  }
  .aide-btn::after {
    content: '';
    position: absolute;
    inset: -11px;
  }
  .explication {
    margin: 10px 0;
    padding: 10px;
    border-radius: var(--rayon);
    background: var(--fond-2);
    color: var(--texte-2);
  }
  .miroir {
    display: inline-flex;
    transform: scaleX(-1);
  }
  .barres {
    margin-top: 12px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .barre {
    display: grid;
    grid-template-columns: 84px 1fr 38px;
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
    height: 20px;
    border-radius: 2px;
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
    border-radius: 2px;
  }
  .val {
    text-align: right;
    font-size: 1.4rem;
    font-weight: 700;
  }
  .legende {
    margin-top: 10px;
  }
  .onglets {
    margin-bottom: 12px;
  }
  .vue {
    margin-top: 10px;
  }
  .exos {
    margin: 8px 0 32px;
  }
</style>
