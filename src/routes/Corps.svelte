<script lang="ts">
  import { aller } from '../lib/router.svelte';
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { moyenneMobile7j, pentePoids } from '../lib/calculs';
  import { ecrireReglages, lireReglages } from '../lib/reglages';
  import { ajouterJours, dateLocale, debutSemaine, formatDateCourte, formatDateLongue, horodatage } from '../lib/dates';
  import { arrondi, nombre } from '../lib/format';
  import { tick, untrack } from 'svelte';
  import { jour as jourCourant } from '../lib/jour.svelte';
  import { toasts } from '../lib/toast.svelte';
  import type { Cardio, Poids } from '../lib/types';
  import Graphique from '../components/Graphique.svelte';
  import FormCardio from '../components/FormCardio.svelte';
  import Icone from '../components/Icone.svelte';
  import LigneBalayable from '../components/LigneBalayable.svelte';
  import Suite from '../components/Suite.svelte';

  const poids = live(() => () => db.poids.orderBy('date').toArray(), [] as Poids[]);
  // Tout le cardio (pour les totaux par mois) ; la liste en montre 30.
  const cardios = live(() => () => db.cardio.orderBy('date').toArray().then((l) => l.reverse()), [] as Cardio[]);

  let onglet = $state<'poids' | 'cardio'>('poids');
  const aujourdhui = $derived(jourCourant.valeur);
  let jour = $state(dateLocale());
  let valeur = $state<number | null>(null);
  let periode = $state<30 | 90 | 365 | 0>(90);
  let formCardio = $state<Cardio | 'nouveau' | null>(null);

  // Valeur proposée : la mesure du jour choisi, sinon la dernière connue ;
  // champ vide à la toute première pesée.
  const proposee = $derived(poids.valeur.find((p) => p.date === jour)?.kg ?? poids.valeur.at(-1)?.kg);
  const affichee = $derived(valeur ?? proposee);
  const mesureDuJour = $derived(poids.valeur.find((p) => p.date === jour));
  const existe = $derived(!!mesureDuJour);

  /** Limites d'une pesée plausible, en kg. */
  const MIN = 20;
  const MAX = 300;

  function ajuster(d: number) {
    valeur = Math.min(MAX, Math.max(MIN, arrondi((affichee ?? 75) + d)));
  }

  let toutesMesures = $state(false);
  let limite = $state(60);
  /** Une mesure touchée dans la liste s'ouvre dans le formulaire du haut. */
  function ouvrirMesure(p: Poids) {
    jour = p.date;
    valeur = null;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Passage à un nouveau jour (appli restée ouverte) : la date proposée suit, sauf si une autre a été choisie.
  let dernierJour = dateLocale();
  $effect(() => {
    const d = aujourdhui;
    if (untrack(() => jour) === dernierJour) jour = d;
    dernierJour = d;
  });

  async function enregistrer() {
    if (affichee === undefined) return;
    if (!jour) {
      toasts.afficher('Choisis une date', { type: 'erreur' });
      return;
    }
    const kg = Math.round(affichee * 10) / 10;
    jourCourant.revoir();
    await tick();
    if (jour > aujourdhui) {
      toasts.afficher('Cette date n’est pas encore passée', { type: 'erreur' });
      return;
    }
    let avant: Poids | undefined;
    await db.transaction('rw', db.poids, async () => {
      const deja = await db.poids.where('date').equals(jour).first();
      avant = deja;
      if (deja) await db.poids.update(deja.id!, { kg });
      else await db.poids.add({ date: jour, kg });
    });
    valeur = null;
    const a = avant;
    if (a && a.kg !== kg) toasts.afficher(`${nombre(a.kg, 1)} kg remplacé par ${nombre(kg, 1)} kg`, { annuler: () => db.poids.put(a) });
    else toasts.afficher(`Poids enregistré : ${nombre(kg, 1)} kg`);
  }

  async function supprimerPoids(p: Poids) {
    await db.poids.delete(p.id!);
    valeur = null;
    if (jour === p.date) jour = aujourdhui;
    toasts.afficher('Mesure supprimée', { annuler: () => db.poids.put(p), duree: 10000 });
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
    if (Math.abs(reste) < 0.2) return { reste, texte: 'Objectif atteint.' };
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
  // Totaux par mois (les 6 derniers mois avec du cardio).
  const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const parMois = $derived.by(() => {
    const m = new Map<string, { n: number; min: number; km: number }>();
    for (const c of cardios.valeur) {
      const k = c.date.slice(0, 7);
      const t = m.get(k) ?? { n: 0, min: 0, km: 0 };
      t.n++;
      t.min += c.dureeSec / 60;
      t.km += (c.distanceM ?? 0) / 1000;
      m.set(k, t);
    }
    return [...m.entries()].slice(0, 6).map(([k, t]) => ({ libelle: `${MOIS[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`, ...t }));
  });
  /** Allure en min/km pour la course et la marche ; vitesse en km/h sinon (vélo, rameur…). */
  function allure(c: Cardio): string | null {
    if (!c.distanceM || c.distanceM < 100 || !c.dureeSec) return null;
    if (!/course|marche|footing|running/i.test(c.type)) return `${nombre(c.distanceM / 1000 / (c.dureeSec / 3600), 1)} km/h`;
    const sec = Math.round(c.dureeSec / (c.distanceM / 1000));
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} /km`;
  }

  function lireValeur(e: Event) {
    const el = e.currentTarget as HTMLInputElement;
    const texte = el.value.replace(',', '.').trim();
    const n = Number(texte);
    if (texte !== '' && n >= MIN && n <= MAX) {
      valeur = n;
      return;
    }
    // L'ancienne valeur revient, et on dit pourquoi.
    el.value = affichee === undefined ? '' : nombre(affichee, 1);
    if (texte === '') return;
    const oubli = n / 10 >= MIN && n / 10 <= MAX ? ` Tu voulais dire ${nombre(n / 10, 1)} ?` : '';
    toasts.afficher(`Le poids doit être entre ${MIN} et ${MAX} kg.${oubli}`, { type: 'erreur', duree: 5000 });
  }
</script>

<div class="page">
  <header class="entete">
    <button class="btn icone discret" aria-label="Retour" onclick={() => aller('/plus')}><Icone nom="retour" /></button>
    <h1>Corps</h1>
  </header>

  <div class="segment">
    <button class={{ actif: onglet === 'poids' }} onclick={() => (onglet = 'poids')}>Poids de corps</button>
    <button class={{ actif: onglet === 'cardio' }} onclick={() => (onglet = 'cardio')}>Cardio</button>
  </div>

  {#if onglet === 'poids'}
    <section class="carte saisie">
      <label class="champ"><span>Date</span><input type="date" bind:value={jour} max={aujourdhui} onchange={() => (valeur = null)} /></label>
      <label class="valeur">
        <input
          class="chiffres"
          inputmode="decimal"
          enterkeyhint="done"
          aria-label="Poids en kg"
          value={affichee === undefined ? '' : nombre(affichee, 1)}
          style:width={affichee === undefined ? '3.6ch' : `${nombre(affichee, 1).length - (nombre(affichee, 1).includes(',') ? 0.5 : 0)}ch`}
          placeholder="ex. 75"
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
      <button class="btn bloc primaire grand" disabled={affichee === undefined} onclick={enregistrer}>{existe ? 'Mettre à jour' : 'Enregistrer'}</button>
      {#if mesureDuJour}
        <button class="btn bloc danger discret" onclick={() => supprimerPoids(mesureDuJour)}>Supprimer cette mesure</button>
      {/if}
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
              { libelle: 'Mesure', couleur: 'var(--gris)', valeurs: graphe.brut, pointsSeuls: true },
              { libelle: 'Moyenne 7 j', couleur: 'var(--accent)', valeurs: graphe.moyenne, epaisseur: 3 },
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
          <span>Poids visé en kg (vide : pas d’objectif)</span>
          <!-- svelte-ignore a11y_autofocus -->
          <input inputmode="decimal" enterkeyhint="done" value={objectif === undefined ? '' : nombre(objectif, 1)} onchange={changerObjectif} onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()} autofocus />
        </label>
      {:else if objectif !== undefined}
        <p>
          <strong class="chiffres">{nombre(objectif, 1)} kg</strong>
          {#if projection}<span class="gris">, encore {nombre(Math.abs(projection.reste), 1)} kg</span>{/if}
        </p>
        {#if projection}<p class="petit gris">{projection.texte}</p>{/if}
      {:else}
        <p class="petit gris">Facultatif : fixe un poids visé pour voir la date estimée au rythme actuel.</p>
      {/if}
    </section>

    {#if poids.valeur.length}
      <section class="carte">
        <h2>{toutesMesures ? 'Toutes les mesures' : 'Mesures récentes'}</h2>
        <ul class="liste">
          {#each poids.valeur.slice(toutesMesures ? -limite : -10).toReversed() as p (p.id)}
            <li>
              <LigneBalayable onsupprimer={() => supprimerPoids(p)}>
                <button class="element mesure" onclick={() => ouvrirMesure(p)}>
                  <span class="flex1">{formatDateLongue(p.date)}</span>
                  <span class="chiffres gras">{nombre(p.kg, 1)} kg</span>
                </button>
              </LigneBalayable>
            </li>
          {/each}
        </ul>
        {#if toutesMesures && limite < poids.valeur.length}{#key limite}<Suite suite={() => (limite += 60)} />{/key}{/if}
        {#if poids.valeur.length > 10 && !toutesMesures}
          <button class="btn bloc discret" onclick={() => (toutesMesures = true)}>Voir les {poids.valeur.length} mesures</button>
        {/if}
        <p class="petit gris">Touche une mesure pour la corriger ou la supprimer.</p>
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
          <div>
            <div class="valeur-stat chiffres">{t.min} min</div>
            <div class="gris">{libelle}, {t.n} séance{t.n > 1 ? 's' : ''}{t.km > 0 ? `, ${nombre(t.km, 1)} km` : ''}</div>
          </div>
        {/each}
      </div>
      {#if parMois.length}
        <ul class="liste mois">
          {#each parMois as m (m.libelle)}
            <li class="ligne">
              <span class="flex1">{m.libelle}</span>
              <span class="chiffres petit gris">{m.n} séance{m.n > 1 ? 's' : ''}{m.km > 0 ? `, ${nombre(m.km, 1)} km` : ''}</span>
              <span class="chiffres gras">{Math.round(m.min)} min</span>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <section class="carte">
      <h2>Historique cardio</h2>
      <ul class="liste">
        {#each cardios.valeur.slice(0, 30) as c (c.id)}
          <li>
            {#if formCardio !== 'nouveau' && formCardio?.id === c.id}
              <FormCardio cardio={c} onfini={() => (formCardio = null)} />
            {:else}
              <button class="element" onclick={() => (formCardio = c)}>
                <span class="flex1">
                  <span class="gras">{c.type}</span>
                  <span class="petit gris" style="display:block">
                    {formatDateCourte(c.date)}, {Math.round(c.dureeSec / 60)} min{c.distanceM ? `, ${nombre(c.distanceM / 1000, 2)} km` : ''}{allure(c) ? `, ${allure(c)}` : ''}{c.niveau ? `, niv. ${c.niveau}` : ''}{c.fcMoy ? `, ${c.fcMoy} bpm` : ''}{c.calories ? `, ${c.calories} kcal` : ''}{c.seanceId !== undefined ? ', en séance' : ''}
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
  }
  .valeur input {
    border: 0;
    background: transparent;
    text-align: center;
    font-size: 6.4rem;
    font-weight: 800;
    line-height: 1;
    height: 1.05em;
    padding: 0;
  }
  .valeur input:focus {
    outline: none;
    text-decoration: underline;
  }
  .valeur input::placeholder {
    font-size: 2.4rem;
  }
  .valeur span {
    font-size: 1.8rem;
  }
  .tendance-poids {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin: 2px 0 4px;
  }
  .tendance-poids strong {
    font-size: 1.9rem;
  }
  .valeur-stat {
    font-size: 2.6rem;
    line-height: 1;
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
  .mois {
    margin-top: 10px;
  }
  .mois li {
    min-height: 44px;
    gap: 10px;
  }
</style>
