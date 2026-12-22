<script lang="ts">
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { resumeSeance } from '../lib/stats';
  import { formatDateCourte, formatDateLongue, formatDuree } from '../lib/dates';
  import { kg, nombre, serieTexte } from '../lib/format';
  import { aller, retour } from '../lib/router.svelte';
  import { scoreSerie, type Changement } from '../lib/calculs';
  import { changementsSeance, mettreAJourModele } from '../lib/seance';
  import { toasts } from '../lib/toast.svelte';
  import { ui } from '../lib/ui.svelte';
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
  /** Max estimé arrondi au dixième ; charges réelles exactes (31,25 kg). */
  const valeurKg = (type: string, v: number) => (type === 'unrm' ? nombre(v, 1) : kg(v));
  const nomExo = (i: number) => exos.valeur.find((e) => e.id === i)?.nom ?? '—';

  // Records regroupés par exercice, le plus marquant en premier.
  const parExercice = $derived.by(() => {
    const m = new Map<number, NonNullable<typeof resume.valeur>['records']>();
    const rang = (t: string) => (t === 'unrm' ? 0 : t === 'charge' ? 1 : t === 'reps' ? 2 : 3);
    for (const r of resume.valeur?.records ?? []) m.set(r.exerciceId, [...(m.get(r.exerciceId) ?? []), r]);
    for (const l of m.values()) l.sort((a, b) => rang(a.type) - rang(b.type));
    return [...m.entries()];
  });

  // « Séance enregistrée ! » seulement juste après « Terminer » ; depuis
  // l'historique, le résumé est une simple fiche de la séance.
  const justeTerminee = $derived(ui.termineeId === id);
  const score = scoreSerie;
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
      // Écarts de reps et de volume totaux (séries de travail).
      const a = e.totalAvant;
      const m = e.totalMaintenant;
      const totaux: string[] = [];
      if (a && m && etat !== 'saute' && etat !== 'nouveau') {
        const dr = m.reps - a.reps;
        if (dr !== 0) totaux.push(`${dr > 0 ? '+' : '−'}${Math.abs(dr)} rep${Math.abs(dr) > 1 ? 's' : ''}`);
        const dv = Math.round(m.volume - a.volume);
        if (dv !== 0 && (m.volume > 0 || a.volume > 0)) totaux.push(`${dv > 0 ? '+' : '−'}${nombre(Math.abs(dv), 0)} kg de volume`);
      }
      return { ...e, etat, totaux: totaux.join(' · '), hausse: !!a && !!m && m.volume + m.reps > a.volume + a.reps };
    });
    // Les exercices faits d'abord ; les exercices sautés en dernier, grisés.
    return [...l.filter((x) => x.etat !== 'saute'), ...l.filter((x) => x.etat === 'saute')];
  });
  const nbProgres = $derived(comparaison.filter((x) => x.etat === 'progres').length);
  const nbSeancesFinies = live(() => () => db.seances.where('statut').equals('terminee').count(), 0);

  // Proposer de mettre à jour le modèle avec les seuls vrais changements
  // (remplacement, ajout, séries en plus, ordre), une case par changement.
  const changements = live(
    () => {
      void resume.valeur;
      void modele.valeur;
      return () => changementsSeance(id);
    },
    [] as Changement[],
  );
  let decoches = $state<number[]>([]);
  const retenus = $derived(changements.valeur.filter((_, i) => !decoches.includes(i)));

  function texteChangement(c: Changement): string {
    if (c.type === 'remplacement') return `${nomExo(c.ancien)} → ${nomExo(c.nouveau)}`;
    if (c.type === 'ajout') return `Ajouter ${nomExo(c.exerciceId)} (${c.series} série${c.series > 1 ? 's' : ''})`;
    if (c.type === 'series') return `${nomExo(c.exerciceId)} : ${c.avant} → ${c.apres} séries`;
    if (c.type === 'supersets') return c.supersets.length ? `Supersets : ${c.supersets.map((g) => g.map(nomExo).join(' + ')).join(', ')}` : 'Plus de superset';
    return `Nouvel ordre : ${c.ordre.map(nomExo).join(', ')}`;
  }

  async function majModele() {
    const avant = await mettreAJourModele(id, $state.snapshot(retenus) as Changement[]);
    decoches = [];
    if (!avant) return;
    toasts.afficher(`Modèle « ${modele.valeur?.nom ?? ''} » mis à jour`, {
      annuler: () => db.modeles.update(avant.modeleId, { items: avant.items, supersets: avant.supersets }),
    });
  }

  function fermer() {
    if (justeTerminee) {
      ui.termineeId = null;
      aller('/');
    } else retour('/historique');
  }
</script>

<div class="page">
  <header class="entete">
    <button class="btn icone discret" aria-label="Retour" onclick={fermer}><Icone nom="retour" /></button>
    <h1>{justeTerminee ? 'Résumé' : (modele.valeur?.nom ?? 'Séance libre')}</h1>
  </header>

  {#if resume.valeur && seance.valeur}
    {const r = $derived(resume.valeur)}
    {#if justeTerminee}
      <div class="bravo">
        <div class="coche-ok" aria-hidden="true"><Icone nom="ok" taille={30} /></div>
        <div>
          <div class="gras grand-titre">{nbSeancesFinies.valeur === 1 ? 'Première séance enregistrée !' : 'Séance enregistrée !'}</div>
          <div class="gris">{modele.valeur?.nom ?? 'Séance libre'} · {formatDateLongue(seance.valeur.date)}</div>
        </div>
      </div>
    {:else}
      <p class="gris date-seance">{formatDateLongue(seance.valeur.date)}</p>
    {/if}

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
                {principal.libelle} : <strong class="or">{principal.type === 'reps' ? `${principal.valeur} reps` : `${valeurKg(principal.type, principal.valeur)} kg`}</strong>
                <span class="gris">(avant : {principal.type === 'reps' ? principal.ancien : valeurKg(principal.type, principal.ancien)})</span>
              </div>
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
              <div class="ligne-ecart">
                <span class="flex1">{nomExo(e.exerciceId)}</span>
                {#if e.etat === 'saute'}
                  <span class="petit">pas fait cette fois</span>
                {:else}
                  <span class="chiffres gris">{e.avant ? serieTexte(e.avant.charge, e.avant.reps) : 'nouveau'}</span>
                  <span class="gris">→</span>
                  <span class="chiffres gras maintenant">{e.maintenant ? serieTexte(e.maintenant.charge, e.maintenant.reps) : '—'}</span>
                  {#if e.etat === 'progres'}<span class="fleche" aria-label="En progrès">↑</span>{/if}
                {/if}
              </div>
              {#if e.totaux}
                <div class={['petit totaux', { hausse: e.hausse }]}>{e.totaux}</div>
              {/if}
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    {#if changements.valeur.length > 0 && modele.valeur}
      <section class="carte maj">
        <div class="gras">Mettre à jour « {modele.valeur.nom} » ?</div>
        <ul class="liste">
          {#each changements.valeur as c, i (i)}
            <li>
              <label class="case">
                <input
                  type="checkbox"
                  checked={!decoches.includes(i)}
                  onchange={(ev) => (decoches = ev.currentTarget.checked ? decoches.filter((x) => x !== i) : [...decoches, i])}
                />
                <span>{texteChangement(c)}</span>
              </label>
            </li>
          {/each}
        </ul>
        <button class="btn bloc discret" disabled={retenus.length === 0} onclick={majModele}>Mettre à jour le modèle</button>
      </section>
    {/if}

    <p class="petit gris total">Total soulevé : {nombre(r.volume, 0)} kg{r.precedente ? ` (la dernière fois : ${nombre(r.precedente.volume, 0)} kg)` : ''}</p>

    <div class="pile">
      {#if justeTerminee}
        <button class="btn bloc grand primaire" onclick={fermer}>Retour à l’accueil</button>
      {/if}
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
  .ligne-ecart {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .totaux {
    color: var(--texte-2);
    margin-top: 2px;
  }
  .totaux.hausse {
    color: var(--hausse);
  }
  .date-seance {
    margin: 0 0 10px;
  }
  .case {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 48px;
    cursor: pointer;
  }
  .case input {
    width: 22px;
    height: 22px;
    flex: none;
    accent-color: var(--bleu);
  }
  .or {
    color: var(--or);
  }
  .vert {
    color: var(--hausse);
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
    color: var(--hausse);
  }
  .fleche {
    font-weight: 800;
  }
  .ecart.saute {
    color: var(--gris);
  }
  .maj .liste {
    margin: 4px 0 8px;
  }
  .total {
    margin: 8px 0 14px;
  }
</style>
