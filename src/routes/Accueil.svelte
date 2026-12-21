<script lang="ts">
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { aller } from '../lib/router.svelte';
  import { demarrerSeance } from '../lib/seance';
  import { exercicesCles } from '../lib/stats';
  import { dateLocale, ecartJours, formatDateCourte, formatDateLongue, formatDuree } from '../lib/dates';
  import { toasts } from '../lib/toast.svelte';
  import type { Exercice, Modele, Muscle, Seance } from '../lib/types';
  import Icone from '../components/Icone.svelte';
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
  const derniereParModele = live(
    () => () =>
      db.seances
        .where('statut')
        .equals('terminee')
        .toArray()
        .then((l) => {
          const m = new Map<number, string>();
          for (const s of l) if (s.modeleId !== undefined && (m.get(s.modeleId) ?? '') < s.date) m.set(s.modeleId, s.date);
          return m;
        }),
    new Map<number, string>(),
  );
  const nbSeances = live(() => () => db.seances.count(), 0);
  const sauvegarde = live(() => () => db.reglages.get('derniereSauvegarde').then((r) => r?.valeur as number | undefined), undefined as number | undefined);
  const exos = live(() => () => db.exercices.toArray(), [] as Exercice[]);
  const cles = live(() => () => exercicesCles(4), [] as Awaited<ReturnType<typeof exercicesCles>>);

  let passee = $state(false);
  let datePassee = $state(dateLocale(Date.now() - 86_400_000));
  let modelePasse = $state<number | ''>('');

  const aujourdhui = dateLocale();
  const joursDepuisSauvegarde = $derived(sauvegarde.valeur ? ecartJours(dateLocale(sauvegarde.valeur), aujourdhui) : undefined);
  // Pas de rappel de sauvegarde pendant une séance (on a autre chose à faire).
  const rappelExport = $derived(!enCours.valeur && nbSeances.valeur > 0 && (joursDepuisSauvegarde === undefined || joursDepuisSauvegarde >= 7));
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
    if (!/^\d{4}-\d{2}-\d{2}$/.test(datePassee)) return;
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

  function ilYA(date: string) {
    const n = ecartJours(date, aujourdhui);
    return n === 0 ? 'aujourd’hui' : n === 1 ? 'hier' : `il y a ${n} j`;
  }
</script>

<div class="page">
  <header class="entete">
    <div class="flex1">
      <h1>Carnet Muscu</h1>
      <div class="gris petit">{formatDateLongue(aujourdhui)}</div>
    </div>
    <a class="btn icone discret" href="#/reglages" aria-label="Réglages"><Icone nom="reglages" /></a>
  </header>

  {#if enCours.valeur}
    <a class="carte reprendre" href={`#/seance/${enCours.valeur.id}`}>
      <div class="flex1">
        <div class="petit">Séance en cours</div>
        <div class="titre">{nomEnCours.valeur ?? 'Séance libre'}</div>
        <div class="petit">Commencée il y a {formatDuree(Date.now() - enCours.valeur.debut)}</div>
      </div>
      <span class="btn primaire">Reprendre</span>
    </a>
  {/if}

  {#if nbSeances.pret && nbSeances.valeur === 0 && !enCours.valeur}
    <div class="carte bienvenue">
      <h2>Crée ta première séance</h2>
      <p>Touche un modèle ci-dessous (Push, Pull ou Legs) pour démarrer, ou pars d’une séance vide.</p>
      <p class="petit gris">Pendant la séance, règle la charge et les répétitions avec − et +, puis valide chaque série avec ✓. La prochaine fois, tes valeurs seront pré-remplies.</p>
    </div>
  {/if}

  {#if rappelExport}
    <div class="bandeau alerte ligne">
      <div class="flex1">
        <strong>Pensez à sauvegarder</strong>
        <div class="petit gris">Dernière sauvegarde : {joursDepuisSauvegarde === undefined ? 'jamais' : `il y a ${joursDepuisSauvegarde} jours`}. L’export est votre seule sauvegarde.</div>
      </div>
      <a class="btn" href="#/donnees">Exporter</a>
    </div>
  {/if}

  <section>
    <h2 class="titre-section">Lancer une séance</h2>
    <div class="modeles">
      {#each modeles.valeur as m (m.id)}
        {const d = $derived(derniereParModele.valeur.get(m.id!))}
        <button class="carte modele" onclick={() => lancer(m.id)} disabled={!!enCours.valeur && enCours.valeur.modeleId !== m.id}>
          <span class="nom">{m.nom}</span>
          <span class="petit gris">{musclesDe(m) || `${m.items.length} exercice${m.items.length > 1 ? 's' : ''}`}</span>
          <span class="petit gris">{m.items.length} exo{m.items.length > 1 ? 's' : ''}{d ? ` · ${ilYA(d)}` : ' · jamais fait'}</span>
          <span class="jouer"><Icone nom="jouer" taille={20} /></span>
        </button>
      {/each}
    </div>
    <div class="grille2">
      <button class="btn" onclick={() => lancer()} disabled={!!enCours.valeur}><Icone nom="plus" taille={20} /> Séance vide</button>
      <button class={['btn', { actif: passee }]} onclick={() => (passee = !passee)}><Icone nom="historique" taille={20} /> Autre date</button>
    </div>
    {#if passee}
      <div class="carte passee">
        <label class="champ"><span>Date</span><input type="date" bind:value={datePassee} max={aujourdhui} /></label>
        <label class="champ">
          <span>Modèle</span>
          <select bind:value={modelePasse}>
            <option value="">Séance vide</option>
            {#each modeles.valeur as m (m.id)}<option value={m.id}>{m.nom}</option>{/each}
          </select>
        </label>
        <button class="btn bloc primaire" onclick={creerPassee}>Saisir cette séance</button>
      </div>
    {/if}
    <a class="lien" href="#/modeles">Gérer les modèles</a>
  </section>

  {#if cles.valeur.length}
    <section>
      <h2 class="titre-section">Tes tendances</h2>
      <div class="carte">
        <ul class="liste">
          {#each cles.valeur as c (c.exercice.id)}
            <li><LigneTendance exercice={c.exercice} tendance={c.tendance} /></li>
          {/each}
        </ul>
      </div>
      <a class="lien" href="#/progression">Tous les progrès</a>
    </section>
  {/if}

  <section class="pied petit gris">
    <p>Dernière sauvegarde : {sauvegarde.valeur ? formatDateCourte(dateLocale(sauvegarde.valeur)) : 'jamais'} · <a href="#/donnees">Export / import</a></p>
    {#if !installee}
      <p><a href="#/aide">Installer l’appli sur l’écran d’accueil</a></p>
    {/if}
  </section>
</div>

<style>
  .reprendre {
    display: flex;
    align-items: center;
    gap: 12px;
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 14%, var(--carte));
    color: var(--texte);
    text-decoration: none;
  }
  .reprendre .titre {
    font-size: 1.3rem;
    font-weight: 800;
  }
  .titre-section {
    margin: 18px 0 8px;
    font-size: 1rem;
    color: var(--texte-2);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .modeles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 10px;
    margin-bottom: 10px;
  }
  .modele {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    min-height: 92px;
    margin: 0;
    text-align: left;
    color: var(--texte);
  }
  .modele:disabled {
    opacity: 0.5;
  }
  .modele:active {
    transform: scale(0.97);
  }
  .modele .nom {
    font-size: 1.25rem;
    font-weight: 800;
  }
  .modele .petit {
    padding-right: 26px;
  }
  .bienvenue {
    border-color: var(--accent);
  }
  .bienvenue h2 {
    margin-bottom: 6px;
  }
  .bienvenue p {
    margin: 0 0 6px;
  }
  .jouer {
    position: absolute;
    right: 12px;
    bottom: 12px;
    color: var(--accent);
  }
  .passee {
    margin-top: 10px;
  }
  .lien {
    display: inline-block;
    padding: 14px 0;
  }
  .pied {
    margin-top: 16px;
  }
</style>
