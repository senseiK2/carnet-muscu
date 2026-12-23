<script lang="ts">
  import { db, enSecondes } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { aller } from '../lib/router.svelte';
  import { POIDS_PAR_DEFAUT, repsPourMonter } from '../lib/coach';
  import { lireReglages, pasPourMateriel } from '../lib/reglages';
  import { meilleureCopie } from '../lib/copies';
  import { demarrerSeance, derniereFois, enregistreeLe } from '../lib/seance';
  import { corpsPour, modeleSuivant, preRemplir, seriesPleines } from '../lib/calculs';
  import { normaliser } from '../lib/superset';
  import { poidsBarre } from '../lib/disques';
  import { kg, nombre, serieTexte } from '../lib/format';
  import Charge from '../components/Charge.svelte';
  import { exercicesCles } from '../lib/stats';
  import { ajouterJours, dateLocale, debutSemaine, ecartJours, formatDateCourte, formatDuree, jourEnLettres } from '../lib/dates';
  import { jour } from '../lib/jour.svelte';
  import { toasts } from '../lib/toast.svelte';
  import type { Exercice, Modele, Muscle, Seance } from '../lib/types';
  import FicheExercice from '../components/FicheExercice.svelte';
  import LigneTendance from '../components/LigneTendance.svelte';

  const enCours = live(() => () => db.seances.where('statut').equals('en_cours').first(), undefined as Seance | undefined);
  const modeles = live(() => () => db.modeles.toArray(), [] as Modele[]);
  const nomEnCours = live(
    () => {
      const m = enCours.valeur?.modeleId;
      return () => (m !== undefined ? db.modeles.get(m).then((x) => x?.nom) : undefined);
    },
    undefined as string | undefined,
  );
  /** Séances terminées, de la plus ancienne à la plus récente. */
  const faites = live(
    () => () => db.seances.where('statut').equals('terminee').toArray().then((l) => l.sort((a, b) => a.debut - b.debut)),
    [] as Seance[],
  );
  const nbSeances = live(() => () => db.seances.count(), 0);
  const sauvegarde = live(() => () => db.reglages.get('derniereSauvegarde').then((r) => r?.valeur as number | undefined), undefined as number | undefined);
  const exos = live(() => () => db.exercices.toArray(), [] as Exercice[]);

  /** Modèle choisi à la main ; sinon celui de la séance en cours, sinon le suivant dans l'habitude. */
  let choisi = $state<number | null>(null);
  /** Modèle créé depuis la dernière séance et jamais fait : c'est sûrement lui qu'on veut essayer. */
  const neuf = $derived(modeles.valeur.find((m) => (m.creeLe ?? 0) > (faites.valeur.at(-1)?.debut ?? 0) && m.items.length > 0 && !faites.valeur.some((s) => s.modeleId === m.id)));
  const propose = $derived(
    neuf?.id ?? modeleSuivant(
      modeles.valeur.map((m) => m.id!),
      faites.valeur.flatMap((s) => (s.modeleId === undefined ? [] : [s.modeleId])),
    ),
  );
  const modele = $derived(modeles.valeur.find((m) => m.id === (enCours.valeur ? enCours.valeur.modeleId : (choisi ?? propose))));
  const faitesDuModele = $derived(modele ? faites.valeur.filter((s) => s.modeleId === modele.id) : []);
  const derniereDate = $derived(faitesDuModele.at(-1)?.date);
  /** Durée habituelle : moyenne des 3 dernières séances de ce modèle, hors durées aberrantes. */
  const duree = $derived.by(() => {
    const l = faitesDuModele.map((s) => (s.fin ?? s.debut) - s.debut).filter((d) => d > 10 * 60_000 && d < 4 * 3_600_000).slice(-3);
    return l.length ? l.reduce((a, b) => a + b, 0) / l.length : null;
  });
  const faitAujourdhui = $derived.by(() => {
    const s = faites.valeur.findLast((x) => x.date === aujourdhui);
    return s ? (modeles.valeur.find((m) => m.id === s.modeleId)?.nom ?? 'Séance libre') : null;
  });

  interface Prevu {
    exercice: Exercice;
    series: number;
    visees?: number;
    /** Faux si l'exercice n'a jamais été fait : charge et reps ne sont alors qu'un point de départ. */
    connu: boolean;
    charge: number;
    reps: number;
  }
  /** Exercices du modèle, avec la première série de travail prévue. `pour` : le modèle lu (null = rien encore). */
  const programme = live(
    () => {
      const items = modele?.items ?? [];
      const modeleId = modele?.id;
      return async () => ({
        pour: modeleId,
        liste: (
          await Promise.all(
            items.map(async (it): Promise<Prevu | undefined> => {
              const [r, corps, e, d] = await Promise.all([lireReglages(), db.poids.orderBy('date').last(), db.exercices.get(it.exerciceId), derniereFois(it.exerciceId, Date.now() + 60_000, undefined, db, modeleId)]);
              if (!e) return undefined;
              const travail = seriesPleines(d.series);
              const charge = travail[0]?.charge ?? 0;
              const { haut } = repsPourMonter(charge, pasPourMateriel(r, e.materiel), { repsVisees: it.reps, depart: 5, corps: corpsPour(e, corps?.kg ?? POIDS_PAR_DEFAUT) });
              const v = preRemplir(travail, 0, e.materiel, it.reps, haut);
              return { exercice: e, series: it.series, visees: it.reps, connu: travail.length > 0, charge: v.charge, reps: v.reps };
            }),
          )
        ).filter((x) => x !== undefined),
      });
    },
    { pour: null as number | undefined | null, liste: [] as Prevu[] },
  );
  /** Tout ce qui fixe la place de « Commencer » est lu : on affiche d'un coup, rien ne bouge ensuite. */
  let pret = $state(false);
  $effect(() => {
    if (enCours.pret && modeles.pret && faites.pret && programme.valeur.pour === modele?.id) pret = true;
  });
  // Les tendances (tout l'historique de quatre exercices) passent après : elles sont en bas de page.
  const cles = live(
    () => {
      const ok = pret;
      return async () => (ok ? exercicesCles(4) : []);
    },
    [] as Awaited<ReturnType<typeof exercicesCles>>,
  );
  /** Charge dessinée : la barre la plus lourde de la séance, sinon le premier exercice déjà fait (ou une barre vide). */
  const vedette = $derived.by(() => {
    const barres = programme.valeur.liste.filter((x) => poidsBarre(x.exercice.materiel) !== undefined);
    const connus = programme.valeur.liste.filter((x) => x.connu);
    return barres.filter((x) => x.connu).sort((a, b) => b.charge - a.charge)[0] ?? connus[0] ?? barres[0];
  });

  const supersets = $derived(normaliser(modele?.supersets, programme.valeur.liste.map((x) => x.exercice.id!)));

  /** Exercice dont on regarde la photo. */
  let fiche = $state<Exercice | null>(null);

  let passee = $state(false);
  let datePassee = $state(dateLocale(Date.now() - 86_400_000));
  let modelePasse = $state<number | ''>('');

  const aujourdhui = $derived(jour.valeur);
  const poids = live(() => () => db.poids.orderBy('date').last().then((p) => p?.kg), undefined as number | undefined);
  /** Séances faites depuis la dernière copie. */
  const nonCopiees = $derived(faites.valeur.filter((s) => enregistreeLe(s) > (sauvegarde.valeur ?? 0)).length);
  /** Base vide alors qu'une copie automatique existe : données perdues, on le dit tout de suite. */
  const aRecuperer = live(() => () => meilleureCopie(), undefined as Awaited<ReturnType<typeof meilleureCopie>>);
  const joursDepuisSauvegarde = $derived(sauvegarde.valeur ? ecartJours(dateLocale(sauvegarde.valeur), aujourdhui) : undefined);
  // Pas de rappel de sauvegarde pendant une séance (on a autre chose à faire).
  const rappelExport = $derived(!enCours.valeur && ((joursDepuisSauvegarde === undefined ? nonCopiees >= 3 : nonCopiees > 0 && joursDepuisSauvegarde >= 7) || (poids.valeur !== undefined && (joursDepuisSauvegarde === undefined || joursDepuisSauvegarde >= 30))));
  const installee = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

  async function lancer(modeleId?: number) {
    if (enCours.valeur) {
      toasts.afficher('Une séance est déjà en cours : la voici.');
      aller(`/seance/${enCours.valeur.id}`);
      return;
    }
    const id = await demarrerSeance({ modeleId });
    aller(`/seance/${id}`);
  }

  async function creerPassee() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(datePassee) || datePassee > aujourdhui) {
      toasts.afficher(datePassee ? 'Cette date n’est pas encore passée' : 'Choisis une date', { type: 'erreur' });
      return;
    }
    const id = await demarrerSeance({ modeleId: modelePasse === '' ? undefined : modelePasse, date: datePassee });
    aller(`/seance/${id}`);
  }

  /** Sous-titre d'un modèle : ses 3 muscles principaux les plus travaillés. */
  const carteExos = $derived(new Map(exos.valeur.map((e) => [e.id!, e])));
  function musclesDe(m: Modele): string {
    const poids = new Map<Muscle, number>();
    for (const it of m.items) {
      for (const mu of carteExos.get(it.exerciceId)?.musclesPrincipaux ?? []) poids.set(mu, (poids.get(mu) ?? 0) + it.series);
    }
    const top = [...poids.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([mu]) => mu.toLowerCase());
    if (top.length === 0) return '';
    const t = top.join(', ');
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  /** Sous chaque modèle : la dernière fois. « Legs A, 27 j » se voit tout de suite. */
  function depuis(id: number) {
    const d = faites.valeur.findLast((s) => s.modeleId === id)?.date;
    if (!d) return 'jamais';
    const n = ecartJours(d, aujourdhui);
    return n <= 0 ? 'aujourd’hui' : n === 1 ? 'hier' : `${n} jours`;
  }
  /** Régularité : séances de la semaine et des 4 dernières semaines. */
  const regularite = $derived.by(() => {
    const depuisLe = (d: string) => faites.valeur.filter((s) => s.date >= d && s.date <= aujourdhui).length;
    const semaine = depuisLe(debutSemaine(aujourdhui));
    const mois = depuisLe(ajouterJours(aujourdhui, -27));
    return mois < 2 ? '' : `${semaine === 0 ? 'Pas encore de séance' : `${semaine} séance${semaine > 1 ? 's' : ''}`} cette semaine, ${mois} en 4 semaines.`;
  });

  function ilYA(date: string) {
    const n = ecartJours(date, aujourdhui);
    return n === 0 ? 'aujourd’hui' : n === 1 ? 'hier' : `il y a ${n} jours`;
  }
</script>

<div class="page accueil">
{#if pret}
  <header>
    <div class="jour">{jourEnLettres(aujourdhui)}{faitAujourdhui && !enCours.valeur ? `. ${faitAujourdhui} fait, la suite :` : ''}</div>
    <h1>{enCours.valeur ? (nomEnCours.valeur ?? 'Séance libre') : (modele?.nom ?? 'Séance libre')}</h1>
    <p class="infos">
      {#if enCours.valeur}
        Commencée il y a {formatDuree(Date.now() - enCours.valeur.debut)}
      {:else if modele}
        {musclesDe(modele) || 'Aucun exercice'}{duree ? `, environ ${formatDuree(duree)}` : ''}. {derniereDate ? `Dernière fois ${ilYA(derniereDate)}.` : 'Jamais fait.'}
      {:else}
        Aucun modèle : ajoute tes exercices au fur et à mesure.
      {/if}
    </p>
  </header>

  {#if regularite && !enCours.valeur}<p class="infos">{regularite}</p>{/if}

  {#if vedette}
    <div class="dessin"><Charge charge={vedette.charge} reps={vedette.reps} materiel={vedette.exercice.materiel} entiere /></div>
  {/if}

  {#if enCours.valeur}
    <a class="btn primaire bloc commencer" href={`#/seance/${enCours.valeur.id}`}>Reprendre</a>
  {:else}
    <button class="btn primaire bloc commencer" onclick={() => lancer(modele?.id)}>Commencer</button>
  {/if}

  {#if nbSeances.pret && nbSeances.valeur === 0}
    <p class="infos">Push = pecs, épaules, triceps. Pull = dos, biceps. Legs = jambes. Alterne-les au fil de la semaine.</p>
  {/if}

  {#if programme.valeur.liste.length}
    <ul class="programme">
      {#each programme.valeur.liste as x (x.exercice.id)}
        {const g = $derived(supersets.find((s) => s.includes(x.exercice.id!)))}
        {#if g?.[0] === x.exercice.id}<li class="infos lie">Superset</li>{/if}
        <li class={{ lie: !!g, fin: g?.at(-1) === x.exercice.id }}><button onclick={() => (fiche = x.exercice)}><span>{x.exercice.nom}</span><strong>{!x.connu ? x.visees ? `${x.series} × ${x.visees} reps` : `${x.series} série${x.series > 1 ? 's' : ''}` : x.charge === 0 ? serieTexte(0, x.reps, enSecondes(x.exercice)) : `${kg(x.charge)} × ${x.reps}`}</strong></button></li>
      {/each}
    </ul>
  {/if}

  {#if nbSeances.pret && nbSeances.valeur === 0 && aRecuperer.valeur?.seances}
    <a class="rappel" href="#/donnees"
      ><span>Tes séances ont disparu ? Une copie du {formatDateCourte(dateLocale(aRecuperer.valeur.date))} en garde {aRecuperer.valeur.seances}.</span><strong>Récupérer</strong></a
    >
  {/if}
  {#if rappelExport}
    <a class="rappel" href="#/donnees"
      ><span>Tes données ne sont que sur ce téléphone. {joursDepuisSauvegarde === undefined ? 'Aucune copie faite.' : nonCopiees ? `${nonCopiees} séance${nonCopiees > 1 ? 's' : ''} depuis la dernière copie.` : `Dernière copie il y a ${joursDepuisSauvegarde} jours.`}</span><strong>Copier</strong></a
    >
  {/if}

  {#if !enCours.valeur}
  <section>
    <h2>Autre séance</h2>
    <div class="choix">
      {#each modeles.valeur as m (m.id)}
        <button class={['btn modele', { choisi: m.id === modele?.id }]} aria-pressed={m.id === modele?.id} onclick={() => ((choisi = m.id!), window.scrollTo({ top: 0, behavior: 'smooth' }))}><span>{m.nom}</span><small>{depuis(m.id!)}</small></button>
      {/each}
      <button class="btn" onclick={() => lancer()}>Séance libre</button>
      <button class="btn" aria-expanded={passee} onclick={() => (passee = !passee)}>Autre date</button>
      <a class="btn" href="#/corps">{poids.valeur === undefined ? 'Me peser' : `${nombre(poids.valeur, 1)} kg`}</a>
    </div>
    {#if passee}
      <div class="carte passee">
        <label class="champ"><span>Date</span><input type="date" bind:value={datePassee} max={aujourdhui} /></label>
        <label class="champ">
          <span>Modèle</span>
          <select bind:value={modelePasse}>
            <option value="">Séance libre</option>
            {#each modeles.valeur as m (m.id)}<option value={m.id}>{m.nom}</option>{/each}
          </select>
        </label>
        <button class="btn bloc primaire" onclick={creerPassee}>Saisir cette séance</button>
      </div>
    {/if}
    <a class="lien" href="#/modeles">Gérer les modèles</a>
  </section>
  {/if}

  {#if cles.valeur.length}
    <section>
      <h2>Tes tendances</h2>
        <ul class="liste">
          {#each cles.valeur as c (c.exercice.id)}
            <li><LigneTendance exercice={c.exercice} tendance={c.tendance} /></li>
          {/each}
        </ul>
      <a class="lien" href="#/progression">Tous les progrès</a>
    </section>
  {/if}

  {#if !installee}
    <p><a class="lien" href="#/aide">Installer l’appli sur l’écran d’accueil</a></p>
  {/if}
{/if}
</div>

{#if fiche}<FicheExercice exercice={fiche} onfermer={() => (fiche = null)} />{/if}

<style>
  .accueil {
    font-family: var(--police-titre);
    font-size: 1.35rem;
    line-height: 1.25;
    padding-top: 16px;
    padding-bottom: calc(var(--nav) + var(--bas) + 24px);
  }
  h1 {
    font-size: 5.4rem;
    font-weight: 800;
    line-height: 1;
    overflow-wrap: anywhere;
  }
  .infos {
    margin: 0;
    color: var(--gris);
  }
  .dessin {
    margin-top: 12px;
  }
  .commencer {
    display: flex;
    min-height: 68px;
    margin: 14px 0;
    font-size: 1.9rem;
    font-weight: 700;
  }
  .programme {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .infos + .programme {
    margin-top: 12px;
  }
  .programme button {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    width: 100%;
    min-height: 44px;
    padding: 3px 0;
    border: 0;
    background: none;
    text-align: left;
  }
  /* Superset : un trait relie les exercices enchaînés. */
  .programme .lie {
    margin-left: -9px;
    padding-left: 6px;
    border-left: 3px solid var(--texte);
  }
  .programme .fin {
    margin-bottom: 6px;
  }
  .programme span {
    min-width: 0;
  }
  .programme strong {
    flex: none;
  }
  .rappel {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 56px;
    margin-top: 14px;
    padding: 10px 0;
    border-block: 1px solid var(--bord);
    color: var(--texte-2);
    text-decoration: none;
  }
  .rappel strong {
    color: var(--accent);
  }
  section {
    margin-top: 24px;
  }
  h2 {
    margin-bottom: 8px;
  }
  .choix {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .choix .btn {
    flex: 1 0 auto;
  }
  .modele {
    flex-direction: column;
    gap: 0;
    padding-block: 6px;
    line-height: 1.1;
  }
  .modele small {
    font-size: 1rem;
    font-weight: 500;
    color: var(--gris);
  }
  .choisi {
    border-color: var(--accent);
    color: var(--accent);
  }
  .passee {
    margin-top: 10px;
  }
  .lien {
    display: inline-block;
    padding: 12px 0;
    color: var(--texte-2);
  }
</style>
