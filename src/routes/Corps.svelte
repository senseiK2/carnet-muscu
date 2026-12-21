<script lang="ts">
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { moyenneMobile7j, pentePoids } from '../lib/calculs';
  import { ecrireReglages, lireReglages } from '../lib/reglages';
  import { ajouterJours, dateLocale, debutSemaine, formatDateCourte, formatDateLongue, horodatage } from '../lib/dates';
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

  // Tendance du poids (régression sur 30 jours) et objectif facultatif.
  const aujourdhui = dateLocale();
  const pente = $derived(pentePoids(poids.valeur.map((p) => ({ date: p.date, valeur: p.kg })), aujourdhui, 30));
  let objectif = $state<number | undefined>(undefined);
  let editionObjectif = $state(false);
  $effect(() => {
    void lireReglages().then((r) => (objectif = r.objectifPoids));
  });
  const moyenneActuelle = $derived(moyenneMobile7j(poids.valeur.map((p) => ({ date: p.date, valeur: p.kg }))).at(-1)?.valeur);
  const projection = $derived.by(() => {
    if (objectif === undefined || moyenneActuelle === undefined) return null;
    const reste = objectif - moyenneActuelle;
    if (Math.abs(reste) < 0.2) return { reste, texte: 'Objectif atteint 🎉' };
    if (pente === null || Math.abs(pente) < 0.02) return { reste, texte: 'Pas encore assez de pesées récentes pour estimer une date.' };
    if (Math.sign(pente) !== Math.sign(reste)) return { reste, texte: 'Au rythme actuel, tu t’éloignes de l’objectif.' };
    const semaines = reste / pente;
    if (semaines > 104) return { reste, texte: 'Au rythme actuel, il faudra plus de 2 ans.' };
    return { reste, texte: `Au rythme actuel : vers le ${formatDateLongue(ajouterJours(aujourdhui, Math.round(semaines * 7)))}.` };
  });
  async function changerObjectif(e: Event) {
    const t = (e.currentTarget as HTMLInputElement).value.replace(',', '.').trim();
    const n = Number(t);
    objectif = t === '' || !Number.isFinite(n) || n <= 0 ? undefined : Math.round(n * 10) / 10;
    await ecrireReglages({ objectifPoids: objectif });
    editionObjectif = false;
  }

  // Cardio : totaux de la semaine en cours et de la précédente, allure.
  const totauxCardio = $derived.by(() => {
    const lundi = debutSemaine(aujourdhui);
    const precedent = ajouterJours(lundi, -7);
    const somme = (debut: string, fin: string) => {
      const l = cardios.valeur.filter((c) => c.date >= debut && c.date <= fin);
      return { n: l.length, min: Math.round(l.reduce((t, c) => t + c.dureeSec, 0) / 60), km: l.reduce((t, c) => t + (c.distanceM ?? 0), 0) / 1000 };
    };
    return { cette: somme(lundi, ajouterJours(lundi, 6)), derniere: somme(precedent, ajouterJours(precedent, 6)) };
  });
  function allure(c: Cardio): string | null {
    if (!c.distanceM || c.distanceM < 100 || !c.dureeSec) return null;
    const secParKm = c.dureeSec / (c.distanceM / 1000);
    const m = Math.floor(secParKm / 60);
    const s = Math.round(secParKm % 60);
    return `${m}:${String(s).padStart(2, '0')} /km`;
  }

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
      <label class="valeur">
        <input
          class="chiffres"
          inputmode="decimal"
          enterkeyhint="done"
          aria-label="Poids en kg"
          value={nombre(affichee, 1)}
          onchange={lireValeur}
          onfocus={(e) => e.currentTarget.select()}
          onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        <span>kg</span>
      </label>
      <div class="reglage">
        <button class="btn" onclick={() => ajuster(-1)}>−1</button>
        <button class="btn" onclick={() => ajuster(-0.1)}>−0,1</button>
        <button class="btn" onclick={() => ajuster(0.1)}>+0,1</button>
        <button class="btn" onclick={() => ajuster(1)}>+1</button>
      </div>
      <button class="btn bloc primaire grand" onclick={enregistrer}>{existe ? 'Mettre à jour' : 'Enregistrer'}</button>
    </section>

    <section class="carte">
      <div class="ligne espace">
        <h2>Évolution</h2>
        {#if derniereMoyenne}<span class="petit gris">Moyenne 7 j : <strong class="chiffres">{nombre(derniereMoyenne, 1)} kg</strong></span>{/if}
      </div>
      {#if pente !== null}
        <p class="tendance-poids">
          <strong class="chiffres">{Math.abs(pente) < 0.05 ? 'Stable' : `${pente > 0 ? '+' : '−'}${nombre(Math.abs(pente), 1)} kg/sem.`}</strong>
          <span class="petit gris">tendance sur 30 jours</span>
        </p>
      {/if}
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

    <section class="carte">
      <div class="ligne espace">
        <h2>Objectif</h2>
        {#if !editionObjectif}
          <button class="btn discret" onclick={() => (editionObjectif = true)}>{objectif === undefined ? 'Définir' : 'Modifier'}</button>
        {/if}
      </div>
      {#if editionObjectif}
        <label class="champ">
          <span>Poids visé (kg) — laisser vide pour aucun objectif</span>
          <!-- svelte-ignore a11y_autofocus -->
          <input inputmode="decimal" enterkeyhint="done" value={objectif === undefined ? '' : nombre(objectif, 1)} onchange={changerObjectif} onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()} autofocus />
        </label>
      {:else if objectif !== undefined}
        <p>
          <strong class="chiffres">{nombre(objectif, 1)} kg</strong>
          {#if projection}<span class="gris"> · encore {nombre(Math.abs(projection.reste), 1)} kg</span>{/if}
        </p>
        {#if projection}<p class="petit gris">{projection.texte}</p>{/if}
      {:else}
        <p class="petit gris">Facultatif : fixe un poids visé pour voir la date estimée au rythme actuel.</p>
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
      <h2>Totaux</h2>
      <div class="grille2">
        {#each [['Cette semaine', totauxCardio.cette], ['Semaine dernière', totauxCardio.derniere]] as const as [libelle, t] (libelle)}
          <div class="stat">
            <div class="valeur-stat chiffres">{t.min} min</div>
            <div class="libelle">{libelle} · {t.n} séance{t.n > 1 ? 's' : ''}{t.km > 0 ? ` · ${nombre(t.km, 1)} km` : ''}</div>
          </div>
        {/each}
      </div>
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
                    {formatDateCourte(c.date)} · {Math.round(c.dureeSec / 60)} min{c.distanceM ? ` · ${nombre(c.distanceM / 1000, 2)} km` : ''}{allure(c) ? ` · ${allure(c)}` : ''}{c.niveau ? ` · niv. ${c.niveau}` : ''}{c.fcMoy ? ` · ${c.fcMoy} bpm` : ''}{c.calories ? ` · ${c.calories} kcal` : ''}{c.seanceId !== undefined ? ' · en séance' : ''}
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
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
    margin-bottom: 10px;
  }
  .reglage .btn {
    padding: 0 4px;
    min-width: 0;
  }
  .valeur {
    display: flex;
    margin-bottom: 8px;
    align-items: baseline;
    justify-content: center;
    gap: 4px;
    background: var(--fond-2);
    border-radius: 12px;
  }
  .valeur input {
    width: 4.5ch;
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
    color: var(--gris);
  }
  .tendance-poids {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin: 2px 0 4px;
  }
  .tendance-poids strong {
    font-size: 1.15rem;
  }
  .valeur-stat {
    font-size: 1.4rem;
    font-weight: 800;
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
