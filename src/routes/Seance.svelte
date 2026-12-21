<script lang="ts">
  // Écran de séance : le cœur de l'appli.
  // - « Dernière fois » + valeurs pré-remplies pour chaque exercice ;
  // - validation d'une série en 1 tap, réglages ± sans clavier ;
  // - chaque tap est enregistré immédiatement (séries en base, brouillon en base) ;
  // - minuteur de repos automatique, écran maintenu allumé.
  import { tick, untrack } from 'svelte';
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { aller } from '../lib/router.svelte';
  import { toasts } from '../lib/toast.svelte';
  import { minuteur } from '../lib/minuteur.svelte';
  import { activerEcranAllume } from '../lib/wakelock';
  import { deverrouillerAudio, vibrer } from '../lib/son';
  import { lireReglages, REGLAGES_DEFAUT, type Reglages } from '../lib/reglages';
  import { preRemplir, seriesTravail } from '../lib/calculs';
  import { dateLocale, formatChrono, formatDateCourte, formatDateLongue, formatDuree } from '../lib/dates';
  import { arrondi, kg, nombre, serieTexte } from '../lib/format';
  import {
    ajouterExercice,
    annulerRetrait,
    changerDateSeance,
    deplacerExercice,
    derniereFois,
    ecrireBrouillon,
    lireBrouillon,
    modifierSerie,
    restaurerSeance,
    restaurerSerie,
    retirerExercice,
    supprimerSeance,
    supprimerSerie,
    terminerSeance,
    validerSerie,
    type Brouillon,
  } from '../lib/seance';
  import type { Cardio, Exercice, Modele, Seance, Serie, SerieProposee } from '../lib/types';
  import ChoixExercice from '../components/ChoixExercice.svelte';
  import Vignette from '../components/Vignette.svelte';
  import Icone from '../components/Icone.svelte';
  import FormCardio from '../components/FormCardio.svelte';

  let { id }: { id: number } = $props();

  const seanceQ = live(() => () => db.seances.get(id), undefined as Seance | undefined);
  const seriesQ = live(() => () => db.series.where('seanceId').equals(id).toArray(), [] as Serie[]);
  const exosQ = live(() => () => db.exercices.toArray(), [] as Exercice[]);
  const cardioQ = live(() => () => db.cardio.where('seanceId').equals(id).toArray(), [] as Cardio[]);
  const modeleQ = live(
    () => {
      const mid = seanceQ.valeur?.modeleId;
      return () => (mid !== undefined ? db.modeles.get(mid) : undefined);
    },
    undefined as Modele | undefined,
  );

  const seance = $derived(seanceQ.valeur);
  const enDirect = $derived(seance?.statut === 'en_cours');
  const exos = $derived(new Map(exosQ.valeur.map((e) => [e.id!, e])));
  const itemsModele = $derived(new Map((modeleQ.valeur?.items ?? []).map((i) => [i.exerciceId, i])));

  let reglages = $state<Reglages>({ ...REGLAGES_DEFAUT });
  let brouillon = $state<Brouillon | null>(null);
  let dernieres = $state<Record<number, { series: Serie[]; date?: string }>>({});
  let choix = $state<{ exId: number; index: number } | null>(null);
  let outils = $state<number | null>(null);
  let selecteur = $state(false);
  let formCardio = $state<Cardio | 'nouveau' | null>(null);
  let maintenant = $state(Date.now());

  // Chargement initial : réglages et brouillon.
  $effect(() => {
    void lireReglages().then((r) => (reglages = r));
    void lireBrouillon(id).then((b) => (brouillon = b));
  });

  // « La dernière fois » de chaque exercice (chargé une fois par exercice).
  $effect(() => {
    const s = seance;
    if (!s) return;
    const avant = s.statut === 'en_cours' ? Date.now() + 60_000 : s.debut;
    for (const exId of s.exercices) {
      if (untrack(() => dernieres[exId]) !== undefined) continue;
      void derniereFois(exId, avant, id).then((d) => (dernieres[exId] = d));
    }
  });

  // Écran allumé et chrono pendant une séance en direct.
  $effect(() => {
    if (!enDirect) return;
    const liberer = activerEcranAllume();
    const t = setInterval(() => (maintenant = Date.now()), 1000);
    return () => {
      liberer();
      clearInterval(t);
    };
  });

  // Séance supprimée ou introuvable : retour à l'accueil.
  $effect(() => {
    if (seanceQ.pret && !seance) aller('/', true);
  });

  // ——— Lignes de séries ———

  interface Ligne {
    index: number;
    serie?: Serie;
    valeurs: SerieProposee;
    numero: number; // numéro de série de travail (les échauffements ne comptent pas)
  }

  function validees(exId: number): Serie[] {
    return seriesQ.valeur.filter((s) => s.exerciceId === exId).sort((a, b) => a.ordre - b.ordre);
  }

  function nbPrevu(exId: number, nbValidees: number): number {
    const b = brouillon?.nb[exId];
    if (b !== undefined) return b;
    if (seance?.statut === 'terminee' && nbValidees > 0) return nbValidees;
    const it = itemsModele.get(exId);
    if (it) return it.series;
    const d = dernieres[exId]?.series.length;
    return d && d > 0 ? d : 3;
  }

  function valeurParDefaut(exId: number, index: number): SerieProposee {
    return preRemplir(dernieres[exId]?.series ?? [], index, exos.get(exId)?.materiel);
  }

  function lignesDe(exId: number): Ligne[] {
    const v = validees(exId);
    const nb = Math.max(nbPrevu(exId, v.length), v.length);
    const res: Ligne[] = [];
    let numero = 0;
    for (let i = 0; i < nb; i++) {
      const serie = v[i];
      const valeurs = serie
        ? { charge: serie.charge, reps: serie.reps, echauffement: serie.echauffement }
        : (brouillon?.val[exId]?.[i] ?? valeurParDefaut(exId, i));
      if (!valeurs.echauffement) numero++;
      res.push({ index: i, serie, valeurs, numero });
    }
    return res;
  }

  const lignes = $derived.by(() => {
    const m = new Map<number, Ligne[]>();
    for (const exId of seance?.exercices ?? []) m.set(exId, lignesDe(exId));
    return m;
  });

  // Ligne sélectionnée : choix de l'utilisateur, sinon la prochaine série à faire.
  const focus = $derived.by(() => {
    if (choix) {
      const l = lignes.get(choix.exId)?.[choix.index];
      if (l) return choix;
    }
    for (const exId of seance?.exercices ?? []) {
      const l = lignes.get(exId)?.find((x) => !x.serie);
      if (l) return { exId, index: l.index };
    }
    return null;
  });

  function sauverBrouillon() {
    if (brouillon) void ecrireBrouillon(id, $state.snapshot(brouillon));
  }

  function definirValeur(exId: number, index: number, v: SerieProposee) {
    if (!brouillon) return;
    brouillon.val[exId] ??= {};
    brouillon.val[exId][index] = v;
    sauverBrouillon();
  }

  // ——— Actions ———

  async function ajuster(exId: number, l: Ligne, champ: 'charge' | 'reps', delta: number) {
    const v = { ...l.valeurs };
    v[champ] = Math.max(0, arrondi(v[champ] + delta));
    if (l.serie) await modifierSerie(l.serie.id!, { [champ]: v[champ] });
    else definirValeur(exId, l.index, v);
  }

  async function saisir(exId: number, l: Ligne, champ: 'charge' | 'reps', texte: string) {
    const n = Number(texte.replace(',', '.').replace(/\s/g, ''));
    if (!Number.isFinite(n) || n < 0) return;
    const v = { ...l.valeurs, [champ]: champ === 'reps' ? Math.round(n) : arrondi(n) };
    if (l.serie) await modifierSerie(l.serie.id!, { [champ]: v[champ] });
    else definirValeur(exId, l.index, v);
  }

  async function basculerEchauffement(exId: number, l: Ligne) {
    if (l.serie) await modifierSerie(l.serie.id!, { echauffement: !l.serie.echauffement });
    else definirValeur(exId, l.index, { ...l.valeurs, echauffement: !l.valeurs.echauffement });
  }

  function reposDe(exId: number): number {
    return itemsModele.get(exId)?.reposSec ?? exos.get(exId)?.reposSec ?? 90;
  }

  async function changerRepos(exId: number, delta: number) {
    const nouveau = Math.max(0, reposDe(exId) + delta);
    const m = modeleQ.valeur;
    const it = itemsModele.get(exId);
    if (m && it && it.reposSec !== undefined) {
      await db.modeles.update(m.id!, { items: m.items.map((i) => (i.exerciceId === exId ? { ...i, reposSec: nouveau } : i)) });
    } else {
      await db.exercices.update(exId, { reposSec: nouveau });
    }
  }

  async function valider(exId: number, l: Ligne) {
    if (l.serie || !brouillon) return;
    deverrouillerAudio();
    const v = { ...l.valeurs };
    const nbValidees = validees(exId).length;
    // Le brouillon de cet exercice est réindexé : la série validée prend la place nbValidees.
    const ancien = brouillon.val[exId] ?? {};
    const nouveau: Record<number, SerieProposee> = {};
    for (const [k, val] of Object.entries(ancien)) {
      const i = Number(k);
      if (i === l.index) continue;
      if (i >= nbValidees && i < l.index) nouveau[i + 1] = val;
      else nouveau[i] = val;
    }
    // Valeurs modifiées par rapport à la dernière fois : on les propage aux séries suivantes.
    const defaut = valeurParDefaut(exId, l.index);
    if (!v.echauffement && (v.charge !== defaut.charge || v.reps !== defaut.reps)) {
      const nb = Math.max(nbPrevu(exId, nbValidees), nbValidees);
      for (let i = l.index + 1; i < nb; i++) if (!nouveau[i]) nouveau[i] = { ...v };
    }
    brouillon.val[exId] = nouveau;
    sauverBrouillon();
    choix = null;
    if (typeof navigator.vibrate === 'function') navigator.vibrate(25);

    const { records } = await validerSerie(id, exId, v);
    if (enDirect) void minuteur.lancer(reposDe(exId), exId);
    if (records.length) {
      const r = records[0];
      const autres = records.length > 1 ? ` (+${records.length - 1} autre${records.length > 2 ? 's' : ''})` : '';
      toasts.afficher(`🏆 Record ! ${r.libelle} : ${r.type === 'reps' ? r.valeur : kg(r.valeur) + ' kg'}${autres}`, { type: 'record', duree: 5000 });
      vibrer([60, 60, 60, 60, 120]);
    }
    await tick();
    document.querySelector('.panneau')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  async function supprimerLigne(exId: number, l: Ligne) {
    if (!brouillon) return;
    if (l.serie) {
      const s = await supprimerSerie(l.serie.id!);
      choix = null;
      if (s) toasts.afficher('Série supprimée', { annuler: () => restaurerSerie(s) });
      return;
    }
    // Série pas encore faite : on la retire du plan.
    const v = validees(exId).length;
    const nb = Math.max(nbPrevu(exId, v), v);
    brouillon.nb[exId] = Math.max(v, nb - 1);
    const ancien = brouillon.val[exId] ?? {};
    const nouveau: Record<number, SerieProposee> = {};
    for (const [k, val] of Object.entries(ancien)) {
      const i = Number(k);
      if (i < l.index) nouveau[i] = val;
      else if (i > l.index) nouveau[i - 1] = val;
    }
    brouillon.val[exId] = nouveau;
    choix = null;
    sauverBrouillon();
  }

  function ajouterSerie(exId: number) {
    if (!brouillon) return;
    const n = lignes.get(exId)?.length ?? 0;
    brouillon.nb[exId] = n + 1;
    sauverBrouillon();
    choix = { exId, index: n };
  }

  async function ajouterExo(exId: number) {
    selecteur = false;
    await ajouterExercice(id, exId);
    await tick();
    document.getElementById(`exo-${exId}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  async function retirer(exId: number) {
    outils = null;
    const a = await retirerExercice(id, exId);
    toasts.afficher(`${exos.get(exId)?.nom ?? 'Exercice'} retiré`, { annuler: () => annulerRetrait(a) });
  }

  async function terminer() {
    await minuteur.passer();
    const garde = await terminerSeance(id);
    if (garde) aller(`/resume/${id}`, true);
    else {
      toasts.afficher('Séance vide : rien n’a été enregistré');
      aller('/', true);
    }
  }

  async function abandonner() {
    await minuteur.passer();
    const inst = await supprimerSeance(id);
    aller(enDirect ? '/' : '/historique', true);
    if (inst) toasts.afficher('Séance supprimée', { annuler: () => restaurerSeance(inst) });
  }

  async function changerDate(e: Event) {
    const d = (e.currentTarget as HTMLInputElement).value;
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) await changerDateSeance(id, d);
  }

  const titre = $derived(modeleQ.valeur?.nom ?? 'Séance libre');
  const nbFaites = $derived(seriesTravail(seriesQ.valeur).length);

  function texteDerniere(exId: number): string | null {
    const d = dernieres[exId];
    if (!d || d.series.length === 0) return null;
    const travail = d.series.filter((s) => !s.echauffement);
    const l = (travail.length ? travail : d.series).map((s) => serieTexte(s.charge, s.reps)).join(' · ');
    return `Dernière fois${d.date ? ` (${formatDateCourte(d.date)})` : ''} : ${l}`;
  }
</script>

<svelte:window onpointerdown={deverrouillerAudio} />

{#if seance && brouillon}
  <div class="page seance">
    <header class="entete">
      <button class="btn icone discret" aria-label="Retour" onclick={() => aller(enDirect ? '/' : '/historique')}><Icone nom="retour" /></button>
      <div class="flex1">
        <h1>{titre}</h1>
        <div class="petit gris">
          {#if enDirect}
            En cours · {formatDuree(maintenant - seance.debut)} · {nbFaites} série{nbFaites > 1 ? 's' : ''}
          {:else}
            {formatDateLongue(seance.date)} · {nbFaites} série{nbFaites > 1 ? 's' : ''}
          {/if}
        </div>
      </div>
      {#if enDirect}
        <button class="btn primaire" onclick={terminer}>Terminer</button>
      {/if}
    </header>

    {#if !enDirect}
      <div class="carte ligne">
        <label class="flex1">
          <span class="petit gris">Date de la séance</span>
          <input type="date" value={seance.date} max={dateLocale()} onchange={changerDate} />
        </label>
        <button class="btn" onclick={() => aller(`/resume/${id}`)}>Résumé</button>
      </div>
    {/if}

    {#each seance.exercices as exId, i (exId)}
      {const e = $derived(exos.get(exId))}
      {const ls = $derived(lignes.get(exId) ?? [])}
      {const derniere = $derived(texteDerniere(exId))}
      <section class="carte exo" id={`exo-${exId}`}>
        <div class="tete-exo">
          <Vignette exercice={e} taille={48} />
          <div class="flex1">
            <h2 class="nom">{e?.nom ?? 'Exercice supprimé'}</h2>
            {#if derniere}
              <div class="derniere">{derniere}</div>
            {:else}
              <div class="derniere">Première fois : valeurs par défaut</div>
            {/if}
          </div>
          <button class="btn icone discret" aria-label="Options de l’exercice" aria-expanded={outils === exId} onclick={() => (outils = outils === exId ? null : exId)}>
            <Icone nom="points" />
          </button>
        </div>

        {#if outils === exId}
          <div class="outils">
            <button class="btn" aria-label="Monter" disabled={i === 0} onclick={() => deplacerExercice(id, exId, -1)}><Icone nom="haut" /></button>
            <button class="btn" aria-label="Descendre" disabled={i === seance.exercices.length - 1} onclick={() => deplacerExercice(id, exId, 1)}><Icone nom="bas" /></button>
            <div class="repos">
              <button class="btn" onclick={() => changerRepos(exId, -15)}>−15</button>
              <span class="chiffres"><Icone nom="chrono" taille={16} /> {formatChrono(reposDe(exId))}</span>
              <button class="btn" onclick={() => changerRepos(exId, 15)}>+15</button>
            </div>
            <button class="btn danger" onclick={() => retirer(exId)}>Retirer</button>
          </div>
        {/if}

        <div class="series">
          {#each ls as l (l.index)}
            {const estFocus = $derived(focus?.exId === exId && focus.index === l.index)}
            <div class={['rangee', { validee: !!l.serie, focus: estFocus }]}>
              <button
                class={['num', { ech: l.valeurs.echauffement }]}
                aria-label={l.valeurs.echauffement ? 'Échauffement : appuyer pour en faire une série de travail' : 'Marquer comme échauffement'}
                onclick={() => basculerEchauffement(exId, l)}
              >{l.valeurs.echauffement ? 'É' : l.numero}</button>
              <button class="valeurs" onclick={() => (choix = estFocus ? null : { exId, index: l.index })}>
                <span class="chiffres">{l.valeurs.charge === 0 ? 'PDC' : kg(l.valeurs.charge)}<small>{l.valeurs.charge === 0 ? '' : ' kg'}</small></span>
                <span class="x">×</span>
                <span class="chiffres">{l.valeurs.reps}</span>
              </button>
              {#if l.serie}
                <span class="coche" aria-label="Série validée"><Icone nom="ok" /></span>
              {:else}
                <button class="valider" aria-label="Valider la série" onclick={() => valider(exId, l)}><Icone nom="ok" taille={28} /></button>
              {/if}
            </div>

            {#if estFocus}
              <div class="panneau">
                <div class="reglage">
                  <button class="btn pas" onclick={() => ajuster(exId, l, 'charge', -reglages.pasCharge)}>−{nombre(reglages.pasCharge, 2)}</button>
                  <label class="valeur">
                    <input
                      class="chiffres"
                      inputmode="decimal"
                      aria-label="Charge en kg"
                      value={nombre(l.valeurs.charge, 2)}
                      onchange={(ev) => saisir(exId, l, 'charge', ev.currentTarget.value)}
                      onfocus={(ev) => ev.currentTarget.select()}
                    />
                    <span>kg</span>
                  </label>
                  <button class="btn pas" onclick={() => ajuster(exId, l, 'charge', reglages.pasCharge)}>+{nombre(reglages.pasCharge, 2)}</button>
                </div>
                <div class="reglage">
                  <button class="btn pas" onclick={() => ajuster(exId, l, 'reps', -reglages.pasReps)}>−{reglages.pasReps}</button>
                  <label class="valeur">
                    <input
                      class="chiffres"
                      inputmode="numeric"
                      aria-label="Répétitions"
                      value={l.valeurs.reps}
                      onchange={(ev) => saisir(exId, l, 'reps', ev.currentTarget.value)}
                      onfocus={(ev) => ev.currentTarget.select()}
                    />
                    <span>reps</span>
                  </label>
                  <button class="btn pas" onclick={() => ajuster(exId, l, 'reps', reglages.pasReps)}>+{reglages.pasReps}</button>
                </div>
                <div class="actions">
                  <button class={['btn ech', { actif: l.valeurs.echauffement }]} aria-pressed={l.valeurs.echauffement} onclick={() => basculerEchauffement(exId, l)}>É</button>
                  <button class="btn icone danger" aria-label={l.serie ? 'Supprimer la série' : 'Retirer cette série'} onclick={() => supprimerLigne(exId, l)}><Icone nom="poubelle" /></button>
                  {#if l.serie}
                    <button class="btn flex1" onclick={() => (choix = null)}>OK</button>
                  {:else}
                    <button class="btn primaire flex1 grand" onclick={() => valider(exId, l)}><Icone nom="ok" /> Valider</button>
                  {/if}
                </div>
              </div>
            {/if}
          {/each}
        </div>

        <button class="btn bloc discret ajout" onclick={() => ajouterSerie(exId)}><Icone nom="plus" taille={20} /> Série</button>
      </section>
    {:else}
      <div class="carte vide">Séance vide : ajoutez un premier exercice.</div>
    {/each}

    <button class="btn bloc grand" onclick={() => (selecteur = true)}><Icone nom="plus" /> Ajouter un exercice</button>

    <section class="carte cardio">
      <h2>Cardio</h2>
      {#each cardioQ.valeur as c (c.id)}
        {#if formCardio !== 'nouveau' && formCardio?.id === c.id}
          <FormCardio cardio={c} seanceId={id} date={seance.date} onfini={() => (formCardio = null)} />
        {:else}
          <button class="element" onclick={() => (formCardio = c)}>
            <span class="flex1"><span class="gras">{c.type}</span> · {Math.round(c.dureeSec / 60)} min{c.distanceM ? ` · ${nombre(c.distanceM / 1000, 2)} km` : ''}</span>
            <Icone nom="crayon" taille={18} />
          </button>
        {/if}
      {/each}
      {#if formCardio === 'nouveau'}
        <FormCardio seanceId={id} date={seance.date} onfini={() => (formCardio = null)} />
      {:else}
        <button class="btn bloc discret" onclick={() => (formCardio = 'nouveau')}><Icone nom="plus" taille={20} /> Ajouter du cardio</button>
      {/if}
    </section>

    <div class="pile fin">
      {#if enDirect}
        <button class="btn bloc grand primaire" onclick={terminer}>Terminer la séance</button>
        <button class="btn bloc danger discret" onclick={abandonner}>Abandonner la séance</button>
      {:else}
        <button class="btn bloc grand" onclick={() => aller('/historique')}>Fermer</button>
        <button class="btn bloc danger discret" onclick={abandonner}>Supprimer la séance</button>
      {/if}
    </div>
  </div>

  {#if selecteur}
    <ChoixExercice titre="Ajouter un exercice" exclus={seance.exercices} onchoisir={ajouterExo} onfermer={() => (selecteur = false)} />
  {/if}
{:else}
  <div class="page"><p class="vide">Chargement…</p></div>
{/if}

<style>
  .seance h1 {
    font-size: 1.35rem;
  }
  .exo {
    padding: 10px;
  }
  .tete-exo {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .nom {
    font-size: 1.08rem;
  }
  .derniere {
    color: var(--gris);
    font-size: 0.88rem;
    margin-top: 2px;
  }
  .outils {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 10px;
    padding: 8px;
    border-radius: 12px;
    background: var(--fond-2);
  }
  .repos {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 1;
    justify-content: center;
  }
  .repos .btn {
    padding: 0 8px;
  }
  .series {
    margin-top: 10px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .rangee {
    display: flex;
    align-items: stretch;
    gap: 6px;
    min-height: 56px;
  }
  .num {
    width: 52px;
    flex: none;
    border-radius: 12px;
    border: 1px solid var(--bord);
    background: var(--fond-2);
    color: var(--texte-2);
    font-weight: 800;
    font-size: 1.05rem;
  }
  .num.ech {
    color: var(--orange);
    border-color: var(--orange);
  }
  .valeurs {
    flex: 1;
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: 10px;
    padding: 0 8px;
    border-radius: 12px;
    border: 1px solid var(--bord);
    background: var(--fond-2);
    color: var(--texte-2);
    font-size: 1.35rem;
    font-weight: 700;
    line-height: 54px;
  }
  .valeurs small {
    font-size: 0.8rem;
    color: var(--gris);
  }
  .x {
    color: var(--gris);
    font-size: 1rem;
  }
  .validee .valeurs {
    color: var(--texte);
    background: color-mix(in srgb, var(--accent) 12%, var(--fond-2));
    border-color: color-mix(in srgb, var(--accent) 40%, var(--bord));
  }
  .focus .valeurs {
    border-color: var(--bleu);
    color: var(--texte);
  }
  .valider,
  .coche {
    width: 60px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 12px;
  }
  .valider {
    border: 2px solid var(--accent);
    background: transparent;
    color: var(--accent);
  }
  .valider:active {
    background: var(--accent);
    color: var(--accent-texte);
  }
  .coche {
    background: var(--accent);
    color: var(--accent-texte);
  }
  .panneau {
    border: 1px solid var(--bleu);
    border-radius: 14px;
    padding: 10px;
    background: var(--fond-2);
    display: flex;
    flex-direction: column;
    gap: 8px;
    scroll-margin: 120px;
  }
  .reglage {
    display: flex;
    gap: 8px;
    align-items: stretch;
  }
  .pas {
    width: 80px;
    min-height: 60px;
    font-size: 1.15rem;
    font-variant-numeric: tabular-nums;
  }
  .valeur {
    flex: 1;
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: 6px;
    border-radius: 12px;
    background: var(--carte);
  }
  .valeur input {
    width: 100%;
    min-width: 0;
    max-width: 120px;
    border: 0;
    background: transparent;
    text-align: right;
    font-size: 1.9rem;
    font-weight: 800;
    padding: 0;
    line-height: 58px;
    min-height: 58px;
  }
  .valeur input:focus {
    outline: none;
    text-decoration: underline;
  }
  .valeur span {
    flex: 1;
    color: var(--gris);
    font-size: 0.95rem;
  }
  .actions {
    display: flex;
    gap: 8px;
  }
  .btn.ech {
    width: 64px;
    font-size: 1.2rem;
    color: var(--orange);
  }
  .btn.ech.actif {
    background: color-mix(in srgb, var(--orange) 25%, transparent);
    border-color: var(--orange);
  }
  .ajout {
    margin-top: 6px;
    color: var(--texte-2);
  }
  .cardio {
    margin-top: 12px;
  }
  .cardio h2 {
    margin-bottom: 4px;
  }
  .fin {
    margin-top: 16px;
  }
</style>
