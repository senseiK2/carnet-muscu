<script lang="ts">
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { resumeSeance } from '../lib/stats';
  import { formatDateCourte, formatDateLongue, formatDuree } from '../lib/dates';
  import { kg, nombre, serieTexte } from '../lib/format';
  import { aller } from '../lib/router.svelte';
  import { unRM } from '../lib/calculs';
  import { mettreAJourModele, modeleDepuisSeance } from '../lib/seance';
  import { toasts } from '../lib/toast.svelte';
  import type { Exercice } from '../lib/types';
  import Icone from '../components/Icone.svelte';

  let { id }: { id: number } = $props();

  const resume = live(() => () => resumeSeance(id), undefined as Awaited<ReturnType<typeof resumeSeance>>);
  const seance = live(() => () => db.seances.get(id), undefined);
  const exos = live(() => () => db.exercices.toArray(), [] as Exercice[]);
  const modele = live(
    () => {
      const m = seance.valeur?.modeleId;
      return () => (m !== undefined ? db.modeles.get(m) : undefined);
    },
    undefined,
  );
  const nomExo = (i: number) => exos.valeur.find((e) => e.id === i)?.nom ?? '—';

  // Records regroupés par exercice, le plus marquant en premier.
  const parExercice = $derived.by(() => {
    const m = new Map<number, NonNullable<typeof resume.valeur>['records']>();
    const rang = (t: string) => (t === 'unrm' ? 0 : t === 'charge' ? 1 : t === 'reps' ? 2 : 3);
    for (const r of resume.valeur?.records ?? []) m.set(r.exerciceId, [...(m.get(r.exerciceId) ?? []), r]);
    for (const l of m.values()) l.sort((a, b) => rang(a.type) - rang(b.type));
    return [...m.entries()];
  });

  /** Score d'une série pour comparer : max estimé, sinon charge puis reps. */
  function score(x: { charge: number; reps: number }) {
    return unRM(x.charge, x.reps) ?? x.charge * 1000 + x.reps;
  }
  const comparaison = $derived.by(() => {
    const l = (resume.valeur?.ecarts ?? []).map((e) => {
      const etat: 'progres' | 'egal' | 'moins' | 'saute' | 'nouveau' = !e.maintenant
        ? 'saute'
        : !e.avant
          ? 'nouveau'
          : score(e.maintenant) > score(e.avant) + 1e-9
            ? 'progres'
            : Math.abs(score(e.maintenant) - score(e.avant)) <= 1e-9
              ? 'egal'
              : 'moins';
      return { ...e, etat };
    });
    // Les exercices faits d'abord ; les exercices sautés en dernier, grisés.
    return [...l.filter((x) => x.etat !== 'saute'), ...l.filter((x) => x.etat === 'saute')];
  });
  const nbProgres = $derived(comparaison.filter((x) => x.etat === 'progres').length);
  const nbSeancesFinies = live(() => () => db.seances.where('statut').equals('terminee').count(), 0);

  // Proposer de mettre à jour le modèle si la séance a différé (exercices, ordre, séries).
  const nouveauxItems = live(
    () => {
      void resume.valeur;
      return () => modeleDepuisSeance(id);
    },
    null as Awaited<ReturnType<typeof modeleDepuisSeance>>,
  );
  async function majModele() {
    const avant = await mettreAJourModele(id);
    if (!avant) return;
    toasts.afficher(`Modèle « ${modele.valeur?.nom ?? ''} » mis à jour`, {
      annuler: () => db.modeles.update(avant.modeleId, { items: avant.items }),
    });
  }
</script>

<div class="page">
  <header class="entete">
    <button class="btn icone discret" aria-label="Retour" onclick={() => aller('/')}><Icone nom="retour" /></button>
    <h1>Résumé</h1>
  </header>

  {#if resume.valeur && seance.valeur}
    {const r = $derived(resume.valeur)}
    <div class="bravo">
      <div class="coche-ok" aria-hidden="true"><Icone nom="ok" taille={30} /></div>
      <div>
        <div class="gras grand-titre">{nbSeancesFinies.valeur === 1 ? 'Première séance enregistrée !' : 'Séance enregistrée !'}</div>
        <div class="gris">{modele.valeur?.nom ?? 'Séance libre'} · {formatDateLongue(seance.valeur.date)}</div>
      </div>
    </div>

    <div class="grille2 stats">
      <div class="stat"><div class="valeur">{r.dureeMs !== undefined ? formatDuree(r.dureeMs) : '—'}</div><div class="libelle">Durée</div></div>
      <div class="stat"><div class="valeur">{r.nbSeries}</div><div class="libelle">Séries de travail{r.nbEchauffements ? ` (+${r.nbEchauffements} échauff.)` : ''}</div></div>
      {#if nbProgres > 0}
        <div class="stat"><div class="valeur vert">{nbProgres}</div><div class="libelle">Exercice{nbProgres > 1 ? 's' : ''} en progrès</div></div>
      {/if}
      {#if parExercice.length > 0}
        <div class="stat"><div class="valeur or">{parExercice.length}</div><div class="libelle">Exercice{parExercice.length > 1 ? 's' : ''} avec un record</div></div>
      {/if}
    </div>

    {#if r.records.length}
      <section class="carte">
        <h2><Icone nom="trophee" taille={20} /> Records</h2>
        <ul class="liste">
          {#each parExercice as [exId, recs] (exId)}
            {const principal = $derived(recs[0])}
            <li class="rec">
              <div class="gras">{nomExo(exId)}</div>
              <div class="petit">
                {principal.libelle} : <strong class="or">{principal.type === 'reps' ? `${principal.valeur} reps` : `${kg(Math.round(principal.valeur * 10) / 10)} kg`}</strong>
                <span class="gris">(avant : {principal.type === 'reps' ? principal.ancien : kg(Math.round(principal.ancien * 10) / 10)})</span>
              </div>
              {#if recs.length > 1}
                <div class="petit gris">Aussi : {recs.slice(1).map((x) => `${x.libelle.toLowerCase()} ${x.type === 'reps' ? x.valeur : kg(Math.round(x.valeur * 10) / 10) + ' kg'}`).join(' · ')}</div>
              {/if}
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    {#if r.precedente}
      <section class="carte">
        <h2>Par rapport au {formatDateCourte(r.precedente.date)}</h2>
        <ul class="liste">
          {#each comparaison as e (e.exerciceId)}
            <li class={['ecart', e.etat]}>
              <span class="flex1">{nomExo(e.exerciceId)}</span>
              {#if e.etat === 'saute'}
                <span class="petit">pas fait cette fois</span>
              {:else}
                <span class="chiffres gris">{e.avant ? serieTexte(e.avant.charge, e.avant.reps) : 'nouveau'}</span>
                <span class="gris">→</span>
                <span class="chiffres gras maintenant">{e.maintenant ? serieTexte(e.maintenant.charge, e.maintenant.reps) : '—'}</span>
                {#if e.etat === 'progres'}<span class="fleche" aria-label="En progrès">↑</span>{/if}
              {/if}
            </li>
          {/each}
        </ul>
        <p class="petit gris">Meilleure série de chaque exercice.</p>
      </section>
    {:else if seance.valeur.modeleId !== undefined}
      <p class="gris petit">Première séance de ce modèle : la comparaison apparaîtra la prochaine fois.</p>
    {/if}

    {#if nouveauxItems.valeur && modele.valeur}
      <section class="carte maj">
        <div class="gras">Mettre à jour le modèle « {modele.valeur.nom} » ?</div>
        <p class="petit gris">
          Cette séance diffère du modèle (exercices, ordre ou nombre de séries). Le modèle reprendra : {nouveauxItems.valeur
            .map((it) => `${nomExo(it.exerciceId)} ×${it.series}`)
            .join(', ')}.
        </p>
        <button class="btn bloc" onclick={majModele}>Mettre à jour le modèle</button>
      </section>
    {/if}

    <p class="petit gris total">Total soulevé : {nombre(r.volume, 0)} kg{r.precedente ? ` (la dernière fois : ${nombre(r.precedente.volume, 0)} kg)` : ''}</p>

    <div class="pile">
      <button class="btn bloc grand primaire" onclick={() => aller('/')}>Retour à l’accueil</button>
      <button class="btn bloc" onclick={() => aller(`/seance/${id}`)}>Corriger la séance</button>
    </div>
  {:else if resume.pret}
    <p class="vide">Séance introuvable.</p>
  {/if}
</div>

<style>
  .stats {
    margin: 12px 0;
  }
  h2 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 6px;
  }
  .rec,
  .ecart {
    padding: 8px 0;
  }
  .ecart {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .or {
    color: var(--or);
  }
  .vert {
    color: var(--accent);
  }
  .bravo {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 4px 0 12px;
  }
  .coche-ok {
    width: 52px;
    height: 52px;
    flex: none;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--accent);
    color: var(--accent-texte);
  }
  .grand-titre {
    font-size: 1.3rem;
  }
  .ecart.progres .maintenant,
  .fleche {
    color: var(--accent);
  }
  .fleche {
    font-weight: 800;
  }
  .ecart.saute {
    color: var(--gris);
  }
  .maj {
    border-color: var(--bleu);
  }
  .total {
    margin: 8px 0 14px;
  }
</style>
