<script lang="ts">
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { resumeSeance } from '../lib/stats';
  import { formatDateCourte, formatDateLongue, formatDuree } from '../lib/dates';
  import { kg, nombre, serieTexte } from '../lib/format';
  import { aller } from '../lib/router.svelte';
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

  const deltaVolume = $derived.by(() => {
    const r = resume.valeur;
    if (!r?.precedente || r.precedente.volume === 0) return undefined;
    return ((r.volume - r.precedente.volume) / r.precedente.volume) * 100;
  });
</script>

<div class="page">
  <header class="entete">
    <button class="btn icone discret" aria-label="Retour" onclick={() => aller('/')}><Icone nom="retour" /></button>
    <h1>Résumé</h1>
  </header>

  {#if resume.valeur && seance.valeur}
    {const r = $derived(resume.valeur)}
    <p class="gris">{modele.valeur?.nom ?? 'Séance libre'} · {formatDateLongue(seance.valeur.date)}</p>

    <div class="grille2 stats">
      <div class="stat"><div class="valeur">{r.dureeMs !== undefined ? formatDuree(r.dureeMs) : '—'}</div><div class="libelle">Durée</div></div>
      <div class="stat"><div class="valeur">{r.nbSeries}</div><div class="libelle">Séries de travail{r.nbEchauffements ? ` (+${r.nbEchauffements} échauff.)` : ''}</div></div>
      <div class="stat"><div class="valeur">{nombre(r.volume, 0)} kg</div><div class="libelle">Volume</div></div>
      <div class="stat">
        <div class="valeur">{r.records.length}</div>
        <div class="libelle">Record{r.records.length > 1 ? 's' : ''} battu{r.records.length > 1 ? 's' : ''}</div>
      </div>
    </div>

    {#if r.records.length}
      <section class="carte">
        <h2><Icone nom="trophee" taille={20} /> Records</h2>
        <ul class="liste">
          {#each r.records as rec (rec.exerciceId + rec.type)}
            <li class="rec">
              <div class="gras">{nomExo(rec.exerciceId)}</div>
              <div class="petit">{rec.libelle} : <strong class="or">{rec.type === 'reps' ? rec.valeur : `${kg(rec.valeur)} kg`}</strong> <span class="gris">(avant {rec.type === 'reps' ? rec.ancien : kg(rec.ancien)})</span></div>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    {#if r.precedente}
      <section class="carte">
        <h2>Par rapport au {formatDateCourte(r.precedente.date)}</h2>
        <p class="gris petit">
          Volume {nombre(r.precedente.volume, 0)} → {nombre(r.volume, 0)} kg
          {#if deltaVolume !== undefined}<strong class={{ plus: deltaVolume >= 0, moins: deltaVolume < 0 }}>({deltaVolume >= 0 ? '+' : ''}{nombre(deltaVolume, 0)} %)</strong>{/if}
          · séries {r.precedente.nbSeries} → {r.nbSeries}
        </p>
        <ul class="liste">
          {#each r.ecarts as e (e.exerciceId)}
            <li class="ecart">
              <span class="flex1">{nomExo(e.exerciceId)}</span>
              <span class="chiffres gris">{e.avant ? serieTexte(e.avant.charge, e.avant.reps) : '—'}</span>
              <span class="gris">→</span>
              <span class="chiffres gras">{e.maintenant ? serieTexte(e.maintenant.charge, e.maintenant.reps) : '—'}</span>
            </li>
          {/each}
        </ul>
        <p class="petit gris">Meilleure série de chaque exercice (1RM estimé).</p>
      </section>
    {:else if seance.valeur.modeleId !== undefined}
      <p class="gris petit">Première séance de ce modèle : la comparaison apparaîtra la prochaine fois.</p>
    {/if}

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
  .plus {
    color: var(--accent);
  }
  .moins {
    color: var(--rouge);
  }
</style>
