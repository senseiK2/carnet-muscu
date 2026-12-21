<script lang="ts">
  // Écran de séance : le cœur de l'appli.
  // - « Dernière fois » + valeurs pré-remplies pour chaque exercice ;
  // - validation d'une série en 1 tap, réglages ± sans clavier ;
  // - chaque tap est enregistré immédiatement (séries en base, brouillon en base) ;
  // - minuteur de repos automatique, écran maintenu allumé ;
  // - séance en direct en plein écran (pas de barre d'onglets), en-tête collant
  //   avec chrono, compteur de séries et pastilles pour sauter d'un exercice à l'autre ;
  // - la ligne active EST le panneau de réglage (pas de doublon) ; les exercices
  //   terminés se replient sur une ligne.
  import { tick, untrack } from 'svelte';
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { aller, retour } from '../lib/router.svelte';
  import { toasts } from '../lib/toast.svelte';
  import { minuteur } from '../lib/minuteur.svelte';
  import { activerEcranAllume } from '../lib/wakelock';
  import { deverrouillerAudio, vibrer } from '../lib/son';
  import { lireReglages, pasPourMateriel, REGLAGES_DEFAUT, type Reglages } from '../lib/reglages';
  import { ui } from '../lib/ui.svelte';
  import { preRemplir, seriesTravail } from '../lib/calculs';
  import { dateLocale, formatChrono, formatDateCourte, formatDateLongue, formatDuree } from '../lib/dates';
  import { arrondi, kg, nombre, serieTexte } from '../lib/format';
  import { seriesTexte } from '../lib/calculs';
  import {
    ajouterExercice,
    annulerRemplacement,
    annulerRetrait,
    ordonnerExercices,
    remplacerExercice,
    changerDateSeance,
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
  import Reordonner from '../components/Reordonner.svelte';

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
  let remplacement = $state<number | null>(null);
  let reorganiser = $state(false);
  /** Feuille « Il reste N séries — Terminer quand même ? ». */
  let confirmerFin = $state(false);
  /** Exercices terminés que l'utilisateur a rouverts (ou repliés à la main). */
  let ouverture = $state<Record<number, boolean>>({});
  /** Séries validées pendant cet écran qui ont battu un record (bordure dorée). */
  let seriesRecord = $state<number[]>([]);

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

  // Séance en direct : plein écran (pas de barre d'onglets, minuteur en bas).
  $effect(() => {
    ui.pleinEcran = enDirect;
    ui.terminer = enDirect ? () => void terminer() : null;
    return () => {
      ui.pleinEcran = false;
      ui.ensuite = null;
      ui.terminer = null;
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

  /** Exercice de la dernière série validée : on y reste tant qu'il reste des séries. */
  let exoCourant = $state<number | null>(null);

  // Ligne sélectionnée : choix de l'utilisateur, sinon la prochaine série à faire
  // (dans l'exercice en cours d'abord, puis dans l'ordre de la séance).
  const focus = $derived.by(() => {
    if (choix) {
      const l = lignes.get(choix.exId)?.[choix.index];
      if (l) return choix;
    }
    if (exoCourant !== null) {
      const l = lignes.get(exoCourant)?.find((x) => !x.serie);
      if (l) return { exId: exoCourant, index: l.index };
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

  function pas(exId: number) {
    return pasPourMateriel(reglages, exos.get(exId)?.materiel);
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
    exoCourant = exId;
    if (typeof navigator.vibrate === 'function') navigator.vibrate(25);

    const { serie, records } = await validerSerie(id, exId, v);
    // Repos court après un échauffement (réglable, 0 = pas de minuteur).
    if (enDirect) {
      const duree = v.echauffement ? reglages.reposEchauffement : reposDe(exId);
      void minuteur.lancer(duree, exId);
      // Le repos s'affiche en plein écran ; « Voir la séance » le réduit en barre.
      ui.reposPlein = duree > 0;
    }
    if (records.length) {
      // Le record est marqué sur la ligne ; le message reste court et en bas.
      seriesRecord = [...seriesRecord, serie.id!];
      toasts.afficher(`🏆 Record : ${serieTexte(v.charge, v.reps)}`, { type: 'record', duree: 3500 });
      vibrer([60, 60, 60, 60, 120]);
    }
    await tick();
    defilerVersFocus(exId);
  }

  /**
   * Après une validation : si la prochaine série est dans un autre exercice, on
   * montre le début de sa carte (nom + « Dernière fois ») ; sinon on centre le panneau.
   */
  function defilerVersFocus(exAvant?: number) {
    const f = focus;
    if (f && f.exId !== exAvant) document.getElementById(`exo-${f.exId}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    else document.getElementById('panneau-actif')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  // À l'ouverture d'une séance en direct, la série active est centrée.
  let centre = false;
  $effect(() => {
    if (centre || !enDirect || !brouillon || !focus || !seriesQ.pret) return;
    centre = true;
    void tick().then(() => defilerVersFocus());
  });

  /** Ajoute une série d'échauffement juste avant la prochaine série à faire (≈ 50 % de la charge). */
  function ajouterEchauffement(exId: number) {
    if (!brouillon) return;
    const ls = lignes.get(exId) ?? [];
    const k = ls.findIndex((l) => !l.serie);
    const position = k < 0 ? ls.length : k;
    const suivante = ls[position]?.valeurs ?? ls.at(-1)?.valeurs ?? valeurParDefaut(exId, 0);
    const p = pas(exId);
    const charge = suivante.charge > 0 ? Math.max(0, arrondi(Math.round((suivante.charge * 0.5) / p) * p)) : 0;
    // Les séries à faire décalées gardent leurs valeurs actuelles.
    const nouveau: Record<number, SerieProposee> = {};
    for (const l of ls) if (!l.serie) nouveau[l.index >= position ? l.index + 1 : l.index] = { ...l.valeurs };
    nouveau[position] = { charge, reps: 10, echauffement: true };
    brouillon.val[exId] = nouveau;
    brouillon.nb[exId] = ls.length + 1;
    sauverBrouillon();
    choix = { exId, index: position };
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

  async function remplacer(nouveauId: number) {
    const ancien = remplacement;
    remplacement = null;
    if (ancien === null) return;
    const a = await remplacerExercice(id, ancien, nouveauId);
    brouillon = await lireBrouillon(id);
    if (dernieres[nouveauId] === undefined) dernieres[nouveauId] = await derniereFois(nouveauId, Date.now() + 60_000, id);
    choix = null;
    toasts.afficher(`${exos.get(ancien)?.nom ?? 'Exercice'} → ${exos.get(nouveauId)?.nom ?? 'exercice'}`, {
      annuler: async () => {
        await annulerRemplacement(a);
        brouillon = await lireBrouillon(id);
      },
    });
    await tick();
    document.getElementById(`exo-${nouveauId}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  async function retirer(exId: number) {
    outils = null;
    const a = await retirerExercice(id, exId);
    toasts.afficher(`${exos.get(exId)?.nom ?? 'Exercice'} retiré`, { annuler: () => annulerRetrait(a) });
  }

  /** « Terminer » : taps ignorés juste après la fermeture du repos, confirmation s'il reste des séries. */
  function demanderFin() {
    if (Date.now() - ui.reposFermeA < 400) return;
    if (restantes > 0) confirmerFin = true;
    else void terminer();
  }

  async function terminer() {
    confirmerFin = false;
    await minuteur.passer();
    ui.termineeId = id;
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
  /** Séries de travail prévues (validées + à faire), pour « 5/21 séries ». */
  const nbPrevues = $derived.by(() => {
    let n = 0;
    for (const ls of lignes.values()) n += ls.filter((l) => !l.valeurs.echauffement).length;
    return Math.max(n, nbFaites);
  });

  /** Séries de travail encore à faire. */
  const restantes = $derived.by(() => {
    let n = 0;
    for (const ls of lignes.values()) n += ls.filter((l) => !l.serie && !l.valeurs.echauffement).length;
    return n;
  });
  const toutFait = $derived(restantes === 0 && nbFaites > 0);

  function estTermine(exId: number): boolean {
    const ls = lignes.get(exId) ?? [];
    return ls.length > 0 && ls.every((l) => l.serie);
  }

  function estReplie(exId: number): boolean {
    if (focus?.exId === exId) return false;
    return ouverture[exId] !== undefined ? !ouverture[exId] : estTermine(exId);
  }

  /**
   * Nom court et distinctif pour les pastilles : « Développé couché haltères »
   * → « Dév. couché halt… ». Le premier mot long est abrégé, la fin reste lisible.
   */
  function nomCourt(nom = ''): string {
    const mots = nom.split(' ');
    if (mots.length > 1 && mots[0].length > 6) mots[0] = mots[0].slice(0, 3) + '.';
    const court = mots.join(' ');
    return court.length > 18 ? court.slice(0, 17).trimEnd() + '…' : court;
  }

  function allerA(exId: number) {
    if (estReplie(exId) && !estTermine(exId)) ouverture[exId] = true;
    document.getElementById(`exo-${exId}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  // « Ensuite : … » dans le minuteur de repos : la prochaine série à faire.
  $effect(() => {
    const f = focus;
    if (!enDirect || !f) {
      ui.ensuite = null;
      return;
    }
    const l = lignes.get(f.exId)?.[f.index];
    if (!l || l.serie) {
      ui.ensuite = null;
      return;
    }
    const nom = exos.get(f.exId)?.nom ?? 'Exercice';
    ui.ensuite = { texte: `${nom} · ${serieTexte(l.valeurs.charge, l.valeurs.reps)}${l.valeurs.echauffement ? ' (échauff.)' : ''}`, cible: 'panneau-actif' };
  });

  function texteResume(exId: number): string {
    return seriesTexte(validees(exId).filter((s) => !s.echauffement), kg);
  }

  function finSaisie(ev: KeyboardEvent) {
    if (ev.key === 'Enter') (ev.currentTarget as HTMLInputElement).blur();
  }

  function texteDerniere(exId: number): string | null {
    const d = dernieres[exId];
    if (!d || d.series.length === 0) return null;
    const travail = d.series.filter((s) => !s.echauffement);
    const l = seriesTexte(travail.length ? travail : d.series, kg);
    return `Dernière fois${d.date ? ` (${formatDateCourte(d.date)})` : ''} : ${l}`;
  }
</script>

<svelte:window onpointerdown={deverrouillerAudio} />

{#if seance && brouillon}
  <div class={['page seance', { direct: enDirect }]}>
    <header class="collant">
      <div class="entete">
        <button class="btn icone discret" aria-label="Retour" onclick={() => (enDirect ? aller('/') : retour('/historique'))}><Icone nom="retour" /></button>
        <div class="flex1 titre">
          <h1>{titre}</h1>
          <div class="petit gris chiffres">
            {#if enDirect}
              {formatDuree(maintenant - seance.debut)} · <strong class="compte">{nbFaites}/{nbPrevues}</strong> séries
            {:else}
              {formatDateLongue(seance.date)} · {nbFaites} série{nbFaites > 1 ? 's' : ''}
            {/if}
          </div>
        </div>
        {#if enDirect}
          <button class={['btn', { primaire: toutFait }]} onclick={demanderFin}>Terminer</button>
        {/if}
      </div>
      {#if seance.exercices.length > 1}
        <div class="puces pastilles" role="navigation" aria-label="Exercices de la séance">
          {#each seance.exercices as exId (exId)}
            {const ls = $derived(lignes.get(exId) ?? [])}
            {const faites = $derived(ls.filter((l) => l.serie && !l.valeurs.echauffement).length)}
            {const prevues = $derived(ls.filter((l) => !l.valeurs.echauffement).length)}
            <button class={['puce pastille', { fini: estTermine(exId), actuel: focus?.exId === exId }]} onclick={() => allerA(exId)}>
              {nomCourt(exos.get(exId)?.nom)} <span class="chiffres">{faites}/{prevues}</span>
            </button>
          {/each}
        </div>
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

    {#each seance.exercices as exId (exId)}
      {const e = $derived(exos.get(exId))}
      {const ls = $derived(lignes.get(exId) ?? [])}
      {const derniere = $derived(texteDerniere(exId))}
      {const replie = $derived(estReplie(exId))}
      <section class={['carte exo', { replie, termine: estTermine(exId) }]} id={`exo-${exId}`}>
        <div class="tete-exo">
          <Vignette exercice={e} taille={replie ? 40 : 48} />
          {#if replie}
            <button class="flex1 resume-exo" aria-expanded="false" onclick={() => (ouverture[exId] = true)}>
              <span class="nom">{e?.nom ?? 'Exercice supprimé'}</span>
              <span class="derniere"><span class="ok-vert">✓</span> {texteResume(exId) || 'échauffements seulement'}</span>
            </button>
          {:else}
            <div class="flex1">
              <h2 class="nom">{e?.nom ?? 'Exercice supprimé'}</h2>
              <div class="derniere">{derniere ?? 'Première fois : commence léger'}</div>
            </div>
            {#if estTermine(exId)}
              <button class="btn icone discret" aria-label="Replier" onclick={() => (ouverture[exId] = false)}><Icone nom="haut" /></button>
            {/if}
          {/if}
          <button class="btn icone discret" aria-label="Options de l’exercice" aria-expanded={outils === exId} onclick={() => (outils = outils === exId ? null : exId)}>
            <Icone nom="points" />
          </button>
        </div>

        {#if outils === exId}
          <div class="outils">
            <button class="btn" onclick={() => ((outils = null), (remplacement = exId))}>Remplacer</button>
            <button class="btn" disabled={seance.exercices.length < 2} onclick={() => ((outils = null), (reorganiser = true))}>Réordonner</button>
            <div class="repos">
              <span class="petit gris">Repos</span>
              <button class="btn" aria-label="Repos −15 s" onclick={() => changerRepos(exId, -15)}>−15</button>
              <span class="chiffres"><Icone nom="chrono" taille={16} /> {formatChrono(reposDe(exId))}</span>
              <button class="btn" aria-label="Repos +15 s" onclick={() => changerRepos(exId, 15)}>+15</button>
            </div>
            <button class="btn danger" onclick={() => retirer(exId)}>Retirer</button>
          </div>
        {/if}

        {#if !replie}
          <div class="series">
            {#each ls as l (l.index)}
              {const estFocus = $derived(focus?.exId === exId && focus.index === l.index)}
              {const record = $derived(!!l.serie && seriesRecord.includes(l.serie.id!))}
              {#if estFocus}
                <div class={['panneau', { valide: !!l.serie }]} id="panneau-actif">
                  <div class="tete-panneau">
                    <span class={['num', { ech: l.valeurs.echauffement }]}>{l.valeurs.echauffement ? 'É' : l.numero}</span>
                    <span class="flex1 gras"
                      >{l.valeurs.echauffement ? 'Échauffement' : `Série ${l.numero}`}{#if e?.materiel === 'Haltères'}<span class="petit gris normal">{' · kg par haltère'}</span>{/if}</span
                    >
                    {#if l.serie}
                      <!-- Correction après coup ; pour ajouter un échauffement : « + Échauffement ». -->
                      <button
                        class={['btn ech', { actif: l.valeurs.echauffement }]}
                        aria-pressed={l.valeurs.echauffement}
                        onclick={() => basculerEchauffement(exId, l)}>Échauff.</button
                      >
                    {/if}
                    <button class="btn icone danger" aria-label={l.serie ? 'Supprimer la série' : 'Retirer cette série'} onclick={() => supprimerLigne(exId, l)}><Icone nom="poubelle" /></button>
                  </div>
                  <div class="reglage">
                    <button class="btn pas" aria-label={`Moins ${nombre(pas(exId), 2)} kg`} onclick={() => ajuster(exId, l, 'charge', -pas(exId))}>−{nombre(pas(exId), 2)}</button>
                    <label class="valeur">
                      <input
                        class="chiffres"
                        inputmode="decimal"
                        enterkeyhint="done"
                        aria-label="Charge en kg"
                        value={nombre(l.valeurs.charge, 2)}
                        onchange={(ev) => saisir(exId, l, 'charge', ev.currentTarget.value)}
                        onfocus={(ev) => ev.currentTarget.select()}
                        onkeydown={finSaisie}
                      />
                      <span>kg</span>
                    </label>
                    <button class="btn pas" aria-label={`Plus ${nombre(pas(exId), 2)} kg`} onclick={() => ajuster(exId, l, 'charge', pas(exId))}>+{nombre(pas(exId), 2)}</button>
                  </div>
                  <div class="reglage">
                    <button class="btn pas" aria-label="Une rep de moins" onclick={() => ajuster(exId, l, 'reps', -reglages.pasReps)}>−{reglages.pasReps}</button>
                    <label class="valeur">
                      <input
                        class="chiffres"
                        inputmode="numeric"
                        enterkeyhint="done"
                        aria-label="Répétitions"
                        value={l.valeurs.reps}
                        onchange={(ev) => saisir(exId, l, 'reps', ev.currentTarget.value)}
                        onfocus={(ev) => ev.currentTarget.select()}
                        onkeydown={finSaisie}
                      />
                      <span>reps</span>
                    </label>
                    <button class="btn pas" aria-label="Une rep de plus" onclick={() => ajuster(exId, l, 'reps', reglages.pasReps)}>+{reglages.pasReps}</button>
                  </div>
                  {#if l.serie}
                    <button class="btn bloc" onclick={() => (choix = null)}>OK</button>
                  {:else}
                    <button class="btn primaire bloc grand" onclick={() => valider(exId, l)}><Icone nom="ok" /> Valider la série</button>
                  {/if}
                </div>
              {:else}
                <div class={['rangee', { validee: !!l.serie, record }]}>
                  <button class={['num', { ech: l.valeurs.echauffement }]} aria-label={`Modifier la série ${l.valeurs.echauffement ? 'd’échauffement' : l.numero}`} onclick={() => (choix = { exId, index: l.index })}
                    >{l.valeurs.echauffement ? 'É' : l.numero}</button
                  >
                  <button class="valeurs" onclick={() => (choix = { exId, index: l.index })}>
                    {#if l.valeurs.charge === 0}
                      <span class="pdc">Poids du corps</span>
                    {:else}
                      <span class="chiffres">{kg(l.valeurs.charge)}<small> kg</small></span>
                    {/if}
                    <span class="x">×</span>
                    <span class="chiffres">{l.valeurs.reps}</span>
                    {#if record}<span class="trophee" aria-label="Record">🏆</span>{/if}
                  </button>
                  {#if l.serie}
                    <span class="coche" aria-label="Série validée"><Icone nom="ok" /></span>
                  {:else}
                    <!-- Seul le panneau actif valide : ici, le tap sélectionne la série. -->
                    <button class="a-faire" aria-label={`Choisir la série ${l.valeurs.echauffement ? 'd’échauffement' : l.numero}`} onclick={() => (choix = { exId, index: l.index })}
                      ><Icone nom="ok" taille={24} /></button
                    >
                  {/if}
                </div>
              {/if}
            {/each}
          </div>

          <div class="ajouts">
            <button class="btn discret ajout" onclick={() => ajouterSerie(exId)}><Icone nom="plus" taille={20} /> Série</button>
            <button class="btn discret ajout" onclick={() => ajouterEchauffement(exId)}><Icone nom="plus" taille={20} /> Échauffement</button>
          </div>
        {/if}
      </section>
    {:else}
      <div class="carte vide">Séance vide : ajoute un premier exercice.</div>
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
        <button class={['btn bloc grand', { primaire: toutFait }]} onclick={demanderFin}>Terminer la séance</button>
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
  {#if remplacement !== null}
    {const ancien = $derived(exos.get(remplacement))}
    <ChoixExercice
      titre="Remplacer l’exercice"
      sousTitre={ancien ? `À la place de : ${ancien.nom}` : ''}
      muscleInitial={ancien?.musclesPrincipaux[0] ?? ''}
      exclus={seance.exercices}
      onchoisir={remplacer}
      onfermer={() => (remplacement = null)}
    />
  {/if}
  {#if confirmerFin}
    <div class="fond-feuille" role="presentation" onclick={() => (confirmerFin = false)}></div>
    <div class="feuille" role="dialog" aria-modal="true" aria-labelledby="titre-fin">
      <h2 id="titre-fin">Il reste {restantes} série{restantes > 1 ? 's' : ''}</h2>
      <p class="gris">Les séries pas faites ne seront pas enregistrées.</p>
      <button class="btn bloc grand primaire" onclick={() => (confirmerFin = false)}>Continuer la séance</button>
      <button class="btn bloc grand" onclick={terminer}>Terminer quand même</button>
    </div>
  {/if}
  {#if reorganiser}
    <Reordonner
      titre="Ordre des exercices"
      elements={seance.exercices.map((x) => ({ id: x, nom: exos.get(x)?.nom ?? 'Exercice supprimé' }))}
      onfermer={() => (reorganiser = false)}
      onvalider={async (ordre) => {
        reorganiser = false;
        await ordonnerExercices(id, ordre);
      }}
    />
  {/if}
{:else}
  <div class="page"><p class="vide">Chargement…</p></div>
{/if}

<style>
  .seance.direct {
    /* Pas de barre d'onglets : place pour le minuteur en bas. */
    padding-bottom: calc(var(--bas) + 140px);
  }
  .collant {
    position: sticky;
    top: 0;
    z-index: 20;
    margin: calc(-12px - var(--haut)) -12px 10px;
    padding: calc(var(--haut) + 6px) 12px 6px;
    background: var(--fond);
    border-bottom: 1px solid var(--bord);
  }
  .collant .entete {
    margin-bottom: 4px;
  }
  .titre {
    min-width: 0;
  }
  .titre .petit {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .seance h1 {
    font-size: 1.25rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .compte {
    color: var(--texte);
  }
  .pastilles {
    padding-bottom: 2px;
  }
  .pastille {
    min-height: 44px;
    font-size: 0.85rem;
    padding: 0 12px;
  }
  .pastille.fini {
    color: var(--accent);
    border-color: color-mix(in srgb, var(--accent) 50%, var(--bord));
  }
  .pastille.actuel {
    border-color: var(--bleu);
    color: var(--texte);
  }
  .exo {
    padding: 10px;
    scroll-margin-top: calc(var(--haut) + 130px);
  }
  .exo.replie {
    padding: 6px 10px;
  }
  .tete-exo {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .nom {
    font-size: 1.08rem;
    font-weight: 700;
  }
  .resume-exo {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    min-width: 0;
    min-height: 52px;
    justify-content: center;
    padding: 0;
    border: 0;
    background: none;
    text-align: left;
  }
  .resume-exo .nom {
    font-size: 1rem;
  }
  .resume-exo .derniere {
    max-width: 100%;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .ok-vert {
    color: var(--accent);
    font-weight: 800;
  }
  .derniere {
    color: var(--texte-2);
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
    display: flex;
    align-items: center;
    justify-content: center;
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
    min-width: 0;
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
  .pdc {
    font-size: 0.95rem;
  }
  .x {
    color: var(--gris);
    font-size: 1rem;
  }
  .trophee {
    font-size: 1rem;
  }
  .validee .valeurs {
    color: var(--texte);
    background: color-mix(in srgb, var(--accent) 12%, var(--fond-2));
    border-color: color-mix(in srgb, var(--accent) 40%, var(--bord));
  }
  .record .valeurs {
    border: 2px solid var(--or);
    background: color-mix(in srgb, var(--or) 14%, var(--fond-2));
  }
  .a-faire,
  .coche {
    width: 60px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 12px;
  }
  .a-faire {
    border: 1px dashed var(--bord-champ);
    background: transparent;
    color: var(--gris);
    opacity: 0.6;
  }
  .coche {
    color: var(--accent);
  }
  .panneau {
    border: 2px solid var(--bleu);
    border-radius: 14px;
    padding: 8px;
    background: var(--fond-2);
    display: flex;
    flex-direction: column;
    gap: 8px;
    scroll-margin: 140px;
  }
  .panneau.valide {
    border-color: var(--accent);
  }
  .tete-panneau {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .normal {
    font-weight: 400;
  }
  .tete-panneau .num {
    height: 44px;
    width: 44px;
    background: var(--carte);
  }
  .reglage {
    display: flex;
    gap: 8px;
    align-items: stretch;
  }
  .pas {
    width: 80px;
    flex: none;
    min-height: 60px;
    padding: 0 4px;
    font-size: 1.15rem;
    font-variant-numeric: tabular-nums;
  }
  .valeur {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: 6px;
    border-radius: 12px;
    background: var(--carte);
    padding: 0 6px;
  }
  .valeur input {
    /* Largeur pour « 102,5 » sans troncature ; l'unité reste visible à côté. */
    flex: 0 1 auto;
    width: 5.2ch;
    min-width: 3ch;
    border: 0;
    background: transparent;
    text-align: right;
    font-size: clamp(1.4rem, 7vw, 1.9rem);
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
    flex: none;
    color: var(--gris);
    font-size: 0.9rem;
  }
  .btn.ech {
    padding: 0 12px;
    font-size: 0.95rem;
    color: var(--orange);
  }
  .btn.ech.actif {
    background: color-mix(in srgb, var(--orange) 25%, transparent);
    border-color: var(--orange);
  }
  .ajouts {
    display: flex;
    gap: 6px;
    margin-top: 6px;
  }
  .ajout {
    flex: 1;
    color: var(--texte-2);
    padding: 0 6px;
  }
  .ajout :global(svg) {
    flex: none;
  }
  .fond-feuille {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: rgb(0 0 0 / 0.5);
  }
  .feuille {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 61;
    max-width: 720px;
    margin: 0 auto;
    padding: 18px calc(var(--droite) + 16px) calc(var(--bas) + 16px) calc(var(--gauche) + 16px);
    border-radius: 20px 20px 0 0;
    background: var(--carte);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .feuille h2 {
    font-size: 1.2rem;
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
  @media (max-width: 360px) {
    .pas {
      width: 64px;
    }
    .valeurs {
      gap: 6px;
      font-size: 1.2rem;
    }
  }
</style>
