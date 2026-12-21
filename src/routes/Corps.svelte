<script lang="ts">
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { moyenneMobile7j } from '../lib/calculs';
  import { ajouterJours, dateLocale, formatDateCourte, formatDateLongue, horodatage } from '../lib/dates';
  import { arrondi, nombre } from '../lib/format';
  import { toasts } from '../lib/toast.svelte';
  import type { Cardio, Poids } from '../lib/types';
  import Graphique from '../components/Graphique.svelte';
  import FormCardio from '../components/FormCardio.svelte';
  import Icone from '../components/Icone.svelte';

  const poids = live(() => () => db.poids.orderBy('date').toArray(), [] as Poids[]);
  const cardios = live(() => () => db.cardio.orderBy('date').reverse().limit(30).toArray(), [] as Cardio[]);

  let onglet = $state<'poids' | 'cardio'>('poids');
  let jour = $state(dateLocale());
  let valeur = $state<number | null>(null);
  let periode = $state<30 | 90 | 365 | 0>(90);
  let formCardio = $state<Cardio | 'nouveau' | null>(null);

  // Valeur proposée : la mesure du jour choisi, sinon la dernière connue.
  const proposee = $derived(poids.valeur.find((p) => p.date === jour)?.kg ?? poids.valeur.at(-1)?.kg ?? 75);
  const affichee = $derived(valeur ?? proposee);
  const existe = $derived(poids.valeur.some((p) => p.date === jour));

  function ajuster(d: number) {
    valeur = Math.max(20, arrondi(affichee + d));
  }

  async function enregistrer() {
    const kg = Math.round(affichee * 10) / 10;
    await db.transaction('rw', db.poids, async () => {
      const deja = await db.poids.where('date').equals(jour).first();
      if (deja) await db.poids.update(deja.id!, { kg });
      else await db.poids.add({ date: jour, kg });
    });
    valeur = null;
    toasts.afficher(`Poids enregistré : ${nombre(kg, 1)} kg`);
  }

  async function supprimerPoids(p: Poids) {
    await db.poids.delete(p.id!);
    toasts.afficher('Mesure supprimée', { annuler: () => db.poids.put(p) });
  }

  const visibles = $derived(periode === 0 ? poids.valeur : poids.valeur.filter((p) => p.date >= ajouterJours(dateLocale(), -periode)));
  const graphe = $derived.by(() => {
    const moy = moyenneMobile7j(poids.valeur.map((p) => ({ date: p.date, valeur: p.kg })));
    const mm = new Map(moy.map((p) => [p.date, p.valeur]));
    const dates = [...new Set(visibles.map((p) => p.date))];
    const brut = new Map(visibles.map((p) => [p.date, p.kg]));
    return {
      x: dates.map((d) => horodatage(d, 12) / 1000),
      brut: dates.map((d) => brut.get(d) ?? null),
      moyenne: dates.map((d) => mm.get(d) ?? null),
    };
  });
  const derniereMoyenne = $derived(graphe.moyenne.at(-1));

  function lireValeur(e: Event) {
    const n = Number((e.currentTarget as HTMLInputElement).value.replace(',', '.'));
    if (Number.isFinite(n) && n > 0) valeur = n;
  }
</script>

<div class="page">
  <header class="entete"><h1>Corps</h1></header>

  <div class="segment">
    <button class={{ actif: onglet === 'poids' }} onclick={() => (onglet = 'poids')}>Poids de corps</button>
    <button class={{ actif: onglet === 'cardio' }} onclick={() => (onglet = 'cardio')}>Cardio</button>
  </div>

  {#if onglet === 'poids'}
    <section class="carte saisie">
      <label class="champ"><span>Date</span><input type="date" bind:value={jour} max={dateLocale()} onchange={() => (valeur = null)} /></label>
      <div class="reglage">
        <button class="btn" onclick={() => ajuster(-1)}>−1</button>
        <button class="btn" onclick={() => ajuster(-0.1)}>−0,1</button>
        <label class="valeur">
          <input class="chiffres" inputmode="decimal" aria-label="Poids en kg" value={nombre(affichee, 1)} onchange={lireValeur} onfocus={(e) => e.currentTarget.select()} />
          <span>kg</span>
        </label>
        <button class="btn" onclick={() => ajuster(0.1)}>+0,1</button>
        <button class="btn" onclick={() => ajuster(1)}>+1</button>
      </div>
      <button class="btn bloc primaire grand" onclick={enregistrer}>{existe ? 'Mettre à jour' : 'Enregistrer'}</button>
    </section>

    <section class="carte">
      <div class="ligne espace">
        <h2>Évolution</h2>
        {#if derniereMoyenne}<span class="petit gris">Moy. 7 j : <strong class="chiffres">{nombre(derniereMoyenne, 1)} kg</strong></span>{/if}
      </div>
      <div class="puces periodes">
        {#each [[30, '1 mois'], [90, '3 mois'], [365, '1 an'], [0, 'Tout']] as const as [p, l] (p)}
          <button class={['puce', { actif: periode === p }]} onclick={() => (periode = p)}>{l}</button>
        {/each}
      </div>
      {#if graphe.x.length > 0}
        {#key `${periode}-${graphe.x.length}-${poids.valeur.length}`}
          <Graphique
            x={graphe.x}
            series={[
              { libelle: 'Mesure', couleur: '#7d879a', valeurs: graphe.brut, pointsSeuls: true },
              { libelle: 'Moyenne 7 j', couleur: '#4fd17a', valeurs: graphe.moyenne, epaisseur: 3 },
            ]}
          />
        {/key}
      {:else}
        <p class="vide">Aucune mesure sur cette période.</p>
      {/if}
    </section>

    {#if poids.valeur.length}
      <section class="carte">
        <h2>Mesures récentes</h2>
        <ul class="liste">
          {#each poids.valeur.slice(-10).reverse() as p (p.id)}
            <li class="ligne mesure">
              <span class="flex1">{formatDateLongue(p.date)}</span>
              <span class="chiffres gras">{nombre(p.kg, 1)} kg</span>
              <button class="btn icone discret danger" aria-label="Supprimer la mesure" onclick={() => supprimerPoids(p)}><Icone nom="poubelle" taille={20} /></button>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  {:else}
    <section class="carte">
      {#if formCardio === 'nouveau'}
        <h2>Nouvelle séance de cardio</h2>
        <FormCardio onfini={() => (formCardio = null)} />
      {:else}
        <button class="btn bloc primaire grand" onclick={() => (formCardio = 'nouveau')}><Icone nom="plus" /> Ajouter du cardio</button>
      {/if}
    </section>

    <section class="carte">
      <h2>Historique cardio</h2>
      <ul class="liste">
        {#each cardios.valeur as c (c.id)}
          <li>
            {#if formCardio !== 'nouveau' && formCardio?.id === c.id}
              <FormCardio cardio={c} onfini={() => (formCardio = null)} />
            {:else}
              <button class="element" onclick={() => (formCardio = c)}>
                <span class="flex1">
                  <span class="gras">{c.type}</span>
                  <span class="petit gris" style="display:block">
                    {formatDateCourte(c.date)} · {Math.round(c.dureeSec / 60)} min{c.distanceM ? ` · ${nombre(c.distanceM / 1000, 2)} km` : ''}{c.niveau ? ` · niv. ${c.niveau}` : ''}{c.fcMoy ? ` · ${c.fcMoy} bpm` : ''}{c.calories ? ` · ${c.calories} kcal` : ''}{c.seanceId !== undefined ? ' · en séance' : ''}
                  </span>
                </span>
                <Icone nom="crayon" taille={18} />
              </button>
            {/if}
          </li>
        {:else}
          <li class="vide">Aucun cardio enregistré.</li>
        {/each}
      </ul>
    </section>
  {/if}
</div>

<style>
  .segment {
    margin-bottom: 12px;
  }
  .reglage {
    display: flex;
    gap: 6px;
    margin-bottom: 10px;
  }
  .reglage .btn {
    padding: 0 6px;
    min-width: 54px;
  }
  .valeur {
    flex: 1;
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: 4px;
    background: var(--fond-2);
    border-radius: 12px;
  }
  .valeur input {
    width: 100%;
    max-width: 90px;
    border: 0;
    background: transparent;
    text-align: right;
    font-size: 1.7rem;
    font-weight: 800;
    padding: 0;
    min-height: 56px;
  }
  .valeur input:focus {
    outline: none;
    text-decoration: underline;
  }
  .valeur span {
    flex: 1;
    color: var(--gris);
  }
  .periodes {
    margin: 8px 0;
  }
  h2 {
    margin-bottom: 4px;
  }
  .mesure {
    padding: 4px 0;
    min-height: 52px;
  }
</style>
