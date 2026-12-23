<script lang="ts">
  // Écran de séance : le cœur de l'appli.
  // - « Dernière fois » + valeurs pré-remplies pour chaque exercice ;
  // - validation d'une série en 1 tap, réglages ± sans clavier ;
  // - chaque tap est enregistré immédiatement (séries en base, brouillon en base) ;
  // - minuteur de repos automatique, écran maintenu allumé ;
  // - séance en direct en plein écran (pas de barre d'onglets), en-tête collant
  //   avec chrono et compteur de séries ;
  // - style « La fonte » : l'exercice actif occupe l'écran (dessin de la charge,
  //   grands chiffres, séries du jour face à la dernière fois) ; les autres
  //   exercices tiennent sur une ligne, à toucher pour y aller.
  import { tick, untrack } from 'svelte';
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { aller, retour } from '../lib/router.svelte';
  import { toasts } from '../lib/toast.svelte';
  import { minuteur } from '../lib/minuteur.svelte';
  import { activerEcranAllume } from '../lib/wakelock';
  import { ecrire, signalerEchec } from '../lib/secours';
  import { copierIci } from '../lib/copies';
  import { reserverDefilement } from '../lib/ecran';
  import { deverrouillerAudio, vibrer } from '../lib/son';
  import { lienMinuteur, lireReglages, pasPourMateriel, REGLAGES_DEFAUT, type Reglages } from '../lib/reglages';
  import { ui } from '../lib/ui.svelte';
  import { corpsPour, erreurSaisie, preRemplir, seriesPleines, suiveurs } from '../lib/calculs';
  import { conseilSeance, conseilSuite, montee, objectif, POIDS_PAR_DEFAUT, repsPourMonter, type Conseil } from '../lib/coach';
  import { enSecondes, estIsolation } from '../lib/db';
  import { dateLocale, formatChrono, formatDateCourte, formatDateLongue, formatDuree } from '../lib/dates';
  import { changerDisques, legendeCharge, poidsBarre } from '../lib/disques';
  import { blocs, normaliser, prochainDuGroupe, type EtatExercice } from '../lib/superset';
  import { arrondi, kg, nombre, serieTexte } from '../lib/format';
  import { seriesTexte } from '../lib/calculs';
  import {
    ajouterExercice,
    annulerSuperset,
    lierExercices,
    sortirDuSuperset,
    annulerRemplacement,
    annulerRetrait,
    ordonnerExercices,
    remplacerExercice,
    changerDateSeance,
    passagesExercice,
    ecrireBrouillon,
    lireBrouillon,
    modifierSerie,
    restaurerSeance,
    restaurerSerie,
    retirerExercice,
    supprimerSeance,
    supprimerSerie,
    supprimerSiVide,
    terminerSeance,
    validerSerie,
    type Brouillon,
    type PassageExercice,
  } from '../lib/seance';
  import type { Cardio, Exercice, Modele, Seance, Serie, SerieProposee } from '../lib/types';
  import ChoixExercice from '../components/ChoixExercice.svelte';
  import Charge from '../components/Charge.svelte';
  import FicheExercice from '../components/FicheExercice.svelte';
  import Vignette from '../components/Vignette.svelte';
  import Icone from '../components/Icone.svelte';
  import FormCardio from '../components/FormCardio.svelte';
  import Reordonner from '../components/Reordonner.svelte';

  let { id }: { id: number } = $props();

  const seanceQ = live(() => () => db.seances.get(id), undefined as Seance | undefined);
  const seriesQ = live(() => () => db.series.where('seanceId').equals(id).toArray(), [] as Serie[]);
  const exosQ = live(() => () => db.exercices.toArray(), [] as Exercice[]);
  const poidsQ = live(() => () => db.poids.orderBy('date').last().then((p) => p?.kg ?? POIDS_PAR_DEFAUT), POIDS_PAR_DEFAUT);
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
  let dernieres = $state<Record<number, { series: Serie[]; date?: string; passages: PassageExercice[] }>>({});
  let choix = $state<{ exId: number; index: number } | null>(null);
  let outils = $state<number | null>(null);
  let selecteur = $state(false);
  let formCardio = $state<Cardio | 'nouveau' | null>(null);
  let maintenant = $state(Date.now());
  let remplacement = $state<number | null>(null);
  let reorganiser = $state(false);
  /** Superset : exercice à lier (feuille de choix), puis choix dans la bibliothèque. */
  let lierAvec = $state<number | null>(null);
  let lierNouveau = $state<number | null>(null);
  /** Feuille « Il reste N séries — Terminer quand même ? ». */
  let confirmerFin = $state(false);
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
      void lireDerniere(exId, avant, s.modeleId).then((d) => (dernieres[exId] = d));
    }
  });

  /** Tout l'historique de l'exercice ; « la dernière fois » est celle du même modèle, sinon la plus récente. */
  async function lireDerniere(exId: number, avant: number, modeleId?: number) {
    const passages = await passagesExercice(exId, avant, id);
    const d = passages.findLast((p) => modeleId !== undefined && p.modeleId === modeleId) ?? passages.at(-1);
    // Une dégressive n'est pas reprise d'office : elle se rajoute d'un tap après la série.
    return { series: d?.series.filter((x) => !x.degressive) ?? [], date: d?.date, passages };
  }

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

  // Séance passée ouverte puis quittée sans rien saisir : elle ne reste pas dans
  // l'historique. Si des séries ont existé, on n'y touche pas (« Annuler » peut les rendre).
  let remplie = false;
  $effect(() => {
    if (seriesQ.valeur.length || cardioQ.valeur.length) remplie = true;
  });
  $effect(() => {
    const seanceId = id;
    return () => {
      if (!remplie) void supprimerSiVide(seanceId);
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
    const series = dernieres[exId]?.series ?? [];
    const visees = itemsModele.get(exId)?.reps;
    const charge = series.find((x) => !x.echauffement)?.charge;
    const haut = visees && charge !== undefined ? repsPourMonter(charge, pas(exId), { repsVisees: visees, depart: visees, corps: corpsDe(exId) }).haut : visees;
    const v = preRemplir(series, index, exos.get(exId)?.materiel, visees, haut);
    // Jamais fait et tenu dans le temps : une demi-minute, pas dix secondes.
    return series.length === 0 && !visees && enSecondes(exos.get(exId)) ? { ...v, reps: 30 } : v;
  }

  /** Poids du corps, si la charge de l'exercice est un lest. */
  const corpsDe = (exId: number) => corpsPour(exos.get(exId), poidsQ.valeur);
  /** Tractions et dips : on peut y ajouter du lest. */
  const lestable = (exId: number) => corpsDe(exId) > 0 && /traction|dips/i.test(exos.get(exId)?.nom ?? '') && !/banc|assist/i.test(exos.get(exId)?.nom ?? '');

  function lignesDe(exId: number): Ligne[] {
    const v = validees(exId);
    const nb = Math.max(nbPrevu(exId, v.length), v.length);
    const res: Ligne[] = [];
    let numero = 0;
    for (let i = 0; i < nb; i++) {
      const serie = v[i];
      const valeurs = serie
        ? { charge: serie.charge, reps: serie.reps, echauffement: serie.echauffement, degressive: serie.degressive }
        : (brouillon?.val[exId]?.[i] ?? valeurParDefaut(exId, i));
      if (!valeurs.echauffement && !valeurs.degressive) numero++;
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
    // Après un rechargement, l'exercice en cours est celui de la dernière série faite.
    const courant = exoCourant ?? derniere(seriesQ.valeur)?.exerciceId;
    // Puis les suivants dans l'ordre, et enfin ceux qu'on avait sautés.
    const ordre = seance?.exercices ?? [];
    const k = courant === undefined ? 0 : Math.max(0, ordre.indexOf(courant));
    for (const depart of [...ordre.slice(k), ...ordre.slice(0, k)]) {
      const g = groupeDe(depart);
      const exId = g ? prochainDuGroupe(g, etatsDe(g), dernierTravail(g))?.id : depart;
      const l = exId === undefined ? undefined : lignes.get(exId)?.find((x) => !x.serie);
      if (l) return { exId: exId!, index: l.index };
    }
    return null;
  });

  // ——— Supersets ———

  const groupes = $derived(normaliser(seance?.supersets, seance?.exercices ?? []));
  const groupeDe = (exId: number) => groupes.find((g) => g.includes(exId));

  function derniere(l: Serie[]): Serie | undefined {
    return l.reduce<Serie | undefined>((m, s) => (!m || s.faiteA > m.faiteA ? s : m), undefined);
  }
  /** Exercice de la dernière série de travail faite dans le superset. */
  const dernierTravail = (g: number[]) => derniere(seriesPleines(seriesQ.valeur).filter((s) => g.includes(s.exerciceId)))?.exerciceId;

  /** Ce qu'il reste à faire par exercice, sans compter la ligne `sauf` (sur le point d'être validée). */
  function etatsDe(g: number[], sauf?: Ligne): Map<number, EtatExercice> {
    return new Map(
      g.map((exId) => {
        const l = (lignes.get(exId) ?? []).filter((x) => !x.serie && x !== sauf);
        return [exId, { reste: l.length, echauffement: !!l[0]?.valeurs.echauffement }];
      }),
    );
  }

  /** Suite du superset une fois `l` validée : l'exercice enchaîné sans repos, s'il y en a un, et le repos du tour. */
  function suiteSuperset(exId: number, l: Ligne): { enchaine?: number; repos: number } {
    const g = groupeDe(exId);
    if (!g) return { repos: reposDe(exId) };
    const etats = etatsDe(g, l);
    const p = l.valeurs.echauffement ? null : prochainDuGroupe(g, etats, exId);
    if (p && !p.repos) return { enchaine: p.id, repos: 0 };
    // Fin du tour : le repos le plus long parmi les exercices qui continuent.
    return { repos: Math.max(reposDe(exId), ...g.filter((x) => etats.get(x)!.reste > 0).map(reposDe)) };
  }

  async function lierA(a: number, b: number) {
    lierAvec = null;
    const avant = await lierExercices(id, a, b);
    choix = null;
    if (avant) toasts.afficher('Superset créé', { annuler: () => annulerSuperset(id, avant) });
    await tick();
    defilerVersFocus();
  }

  async function lierANouveau(b: number) {
    const a = lierNouveau;
    lierNouveau = null;
    if (a === null) return;
    await ajouterExercice(id, b);
    await lierA(a, b);
  }

  async function sortir(exId: number) {
    outils = null;
    const avant = await sortirDuSuperset(id, exId);
    if (avant) toasts.afficher(`Sorti du superset : ${exos.get(exId)?.nom ?? 'exercice'}`, { annuler: () => annulerSuperset(id, avant) });
  }

  function sauverBrouillon() {
    if (!brouillon) return;
    const plan = $state.snapshot(brouillon);
    void ecrire(() => ecrireBrouillon(id, plan));
  }

  /** Valeurs choisies sur une ligne à faire ; on garde celles qui étaient proposées. */
  function definirValeur(exId: number, l: Ligne, v: SerieProposee) {
    if (!brouillon) return;
    const { charge, reps } = l.valeurs;
    brouillon.val[exId] ??= {};
    brouillon.val[exId][l.index] = { ...v, propose: l.valeurs.propose ?? { charge, reps } };
    sauverBrouillon();
  }

  // Série faite en cours de correction : les séries à faire qui la suivent. Fixé à la
  // première touche, pour que « + + + » n'entraîne pas une autre série au passage.
  let correction: { id: number; charge: number[]; reps: number[] } | null = null;
  $effect(() => {
    void choix;
    correction = null;
  });

  async function corriger(exId: number, l: Ligne, champ: 'charge' | 'reps', valeur: number) {
    const s = l.serie!;
    const ls = lignes.get(exId) ?? [];
    const seule = s.echauffement || !!s.degressive || valeur === 0;
    if (!seule && correction?.id !== s.id) {
      const index = (c: 'charge' | 'reps') => suiveurs(ls, l.index, s, c).map((x) => x.index);
      correction = { id: s.id!, charge: index('charge'), reps: index('reps') };
    }
    if (brouillon && !seule) {
      brouillon.val[exId] ??= {};
      for (const i of correction![champ]) if (ls[i] && !ls[i].serie) brouillon.val[exId][i] = suivre(ls[i].valeurs, champ, valeur);
      sauverBrouillon();
    }
    if (valeur < s[champ]) seriesRecord = seriesRecord.filter((x) => x !== s.id);
    await modifierSerie(s.id!, { [champ]: valeur, ...(champ !== 'reps' ? {} : valeur === 0 ? { echec: true } : s.reps === 0 ? { echec: false } : {}) });
  }

  /** Une série à faire reprend la valeur d'une série précédente. */
  function suivre(v: SerieProposee, champ: 'charge' | 'reps', valeur: number): SerieProposee {
    return { ...v, [champ]: valeur, ...(v.propose ? { propose: { ...v.propose, [champ]: valeur } } : {}) };
  }

  // ——— Actions ———

  async function ajuster(exId: number, l: Ligne, champ: 'charge' | 'reps', delta: number) {
    const v = { ...l.valeurs };
    // 0 rep avec une charge : une barre ratée. Au poids du corps, 1 au moins.
    v[champ] = Math.max(champ === 'reps' && l.valeurs.charge === 0 ? 1 : 0, arrondi(v[champ] + delta));
    if (delta > 0 && erreurSaisie(champ, v[champ], exos.get(exId)?.materiel, 0, enSecondes(exos.get(exId)))) return;
    if (l.serie) await corriger(exId, l, champ, v[champ]);
    else definirValeur(exId, l, v);
  }

  async function saisir(exId: number, l: Ligne, champ: 'charge' | 'reps', el: HTMLInputElement) {
    const texte = el.value.replace(',', '.').replace(/\s/g, '');
    const n = texte === '' ? NaN : Number(texte);
    const erreur = erreurSaisie(champ, n, exos.get(exId)?.materiel, l.valeurs.charge > 0 ? 0 : 1, enSecondes(exos.get(exId)));
    if (erreur) {
      // On remet l'ancienne valeur et on dit pourquoi.
      el.value = nombre(l.valeurs[champ], 2);
      toasts.afficher(erreur, { type: 'erreur' });
      return;
    }
    const v = { ...l.valeurs, [champ]: champ === 'reps' ? Math.round(n) : arrondi(n) };
    if (l.serie) await corriger(exId, l, champ, v[champ]);
    else definirValeur(exId, l, v);
  }

  /** Plus petite charge possible : la barre vide. */
  const chargeMin = (exId: number) => poidsBarre(exos.get(exId)?.materiel);

  /** Conseil du moment (voir coach.ts) : avant la première série, puis si une série tombe loin du compte. */
  function conseilPour(exId: number, l: Ligne): Conseil | null {
    if (!enDirect || l.serie || l.valeurs.echauffement || l.valeurs.degressive || enSecondes(exos.get(exId))) return null;
    const it = itemsModele.get(exId);
    const o = { pas: pas(exId), chargeMin: chargeMin(exId), corps: corpsDe(exId) };
    const faites = seriesPleines(validees(exId));
    const c = faites.length
      ? conseilSuite(faites[faites.length - 1], { ...o, visees: it?.reps, prochaine: l.valeurs.charge })
      : conseilSeance(dernieres[exId]?.passages ?? [], { ...o, aujourdhui: dateLocale(), series: it?.series, repsVisees: it?.reps, modeleId: seance?.modeleId, lestable: lestable(exId) });
    if (c?.genre === 'serie' && seriesAjoutees.includes(exId)) return null;
    return c && l.valeurs.charge === c.avant && !erreurSaisie('charge', c.charge, exos.get(exId)?.materiel) ? c : null;
  }

  /** Ce qu'il faut faire pour monter : « Vise 12 partout pour passer à 30 kg. » */
  function objectifPour(exId: number, l: Ligne): string | null {
    const d = dernieres[exId];
    const visees = itemsModele.get(exId)?.reps;
    if (!enDirect || !d || l.serie || l.valeurs.echauffement || l.valeurs.degressive || enSecondes(exos.get(exId))) return null;
    if (d.passages.length === 0 && !visees) return null;
    // Série lourde puis plus légères : « partout » ne voudrait rien dire.
    if ((lignes.get(exId) ?? []).some((x) => !x.valeurs.echauffement && !x.valeurs.degressive && x.valeurs.charge !== l.valeurs.charge)) return null;
    return objectif(d.passages, l.valeurs.charge, l.valeurs.reps, { pas: pas(exId), repsVisees: visees, modeleId: seance?.modeleId, corps: corpsDe(exId), lestable: lestable(exId) });
  }

  /** Exercices où le conseil « Ajouter une série » a été suivi. */
  let seriesAjoutees = $state<number[]>([]);

  /** Conseil accepté : toutes les séries prévues à l'ancienne charge changent. */
  function suivreConseil(exId: number, c: Conseil) {
    if (!brouillon) return;
    if (c.genre === 'serie') {
      const garde = choix;
      ajouterSerie(exId);
      choix = garde;
      seriesAjoutees = [...seriesAjoutees, exId];
      return;
    }
    brouillon.val[exId] ??= {};
    for (const x of lignes.get(exId) ?? []) {
      if (x.serie || x.valeurs.echauffement || x.valeurs.degressive || (!c.tout && x.valeurs.charge !== c.avant)) continue;
      const w = suivre(x.valeurs, 'charge', c.charge);
      brouillon.val[exId][x.index] = c.reps === undefined ? w : suivre(w, 'reps', c.reps);
    }
    sauverBrouillon();
  }

  /** Menu ⋯ : ferme la feuille, puis fait l'action sur l'exercice (lu avant la fermeture). */
  function depuisMenu(f: (exId: number) => void) {
    const exId = outils;
    outils = null;
    if (exId !== null) f(exId);
  }

  /** Exercice dont on regarde la photo. */
  let fiche = $state<number | null>(null);

  function pas(exId: number) {
    return pasPourMateriel(reglages, exos.get(exId)?.materiel);
  }

  async function basculerEchauffement(exId: number, l: Ligne) {
    if (l.serie) await modifierSerie(l.serie.id!, { echauffement: !l.serie.echauffement });
    else definirValeur(exId, l, { ...l.valeurs, echauffement: !l.valeurs.echauffement });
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

  /** Empêche un double tap d'enregistrer deux séries. */
  let validation = false;
  /** Série suivante sans repos : elle prend la place du bouton, un double tap ne doit pas la valider. */
  let enchaineA = 0;

  async function valider(exId: number, l: Ligne) {
    if (validation || Date.now() - enchaineA < 500) return;
    validation = true;
    const avant = brouillon && $state.snapshot(brouillon);
    try {
      await enregistrer(exId, l);
    } catch (e) {
      // Rien n'a été noté : la saisie revient telle quelle, et on le dit.
      if (avant) brouillon = avant;
      signalerEchec(e, 'Série pas enregistrée. Touche encore « Valider », ou ferme et rouvre l’appli.');
    } finally {
      validation = false;
    }
  }

  async function enregistrer(exId: number, l: Ligne) {
    if (l.serie || !brouillon) return;
    deverrouillerAudio();
    const v = { ...l.valeurs };
    const suite = suiteSuperset(exId, l);
    // Charge ou reps modifiées : les séries suivantes prévues pareil suivent.
    const ls = lignes.get(exId) ?? [];
    const avant = v.propose ?? v;
    // Reps visées réglées : une série ratée ne change pas l'objectif des suivantes.
    const seule = v.echauffement || !!v.degressive;
    const objectif = itemsModele.get(exId)?.reps !== undefined;
    const suivent = (champ: 'charge' | 'reps') =>
      new Set(seule || v[champ] === avant[champ] || (champ === 'reps' && (objectif || v.reps === 0)) ? [] : suiveurs(ls, l.index, avant, champ));
    const charges = suivent('charge');
    const repsSuivies = suivent('reps');
    // La série validée passe après celles déjà faites. Si elle n'était pas la première à faire,
    // les autres sont décalées et gardent leurs valeurs.
    const aFaire = ls.filter((x) => !x.serie);
    const decale = aFaire[0]?.index !== l.index;
    const premier = (aFaire[0]?.index ?? 0) + 1;
    const nouveau: Record<number, SerieProposee> = {};
    aFaire
      .filter((x) => x.index !== l.index)
      .forEach((x, i) => {
        if (!decale && !brouillon!.val[exId]?.[x.index] && !charges.has(x) && !repsSuivies.has(x)) return;
        let w = { ...x.valeurs };
        if (charges.has(x)) w = suivre(w, 'charge', v.charge);
        if (repsSuivies.has(x)) w = suivre(w, 'reps', v.reps);
        nouveau[premier + i] = w;
      });
    brouillon.val[exId] = nouveau;
    const plan = $state.snapshot(brouillon);
    choix = null;
    exoCourant = exId;
    derniereFaite = null;
    if (suite.enchaine !== undefined) enchaineA = Date.now();
    if (typeof navigator.vibrate === 'function') navigator.vibrate(25);

    const { serie, records: battus } = await ecrire(() => validerSerie(id, exId, v, undefined, plan));
    // Un max estimé sur le seul lest n'a pas de sens.
    const records = battus.filter((r) => r.type !== 'unrm' || !/corps|Élastique/.test(exos.get(exId)?.materiel ?? ''));
    derniereFaite = { exId, id: serie.id! };
    let departIphone = 0;
    // Repos court après un échauffement (réglable, 0 = pas de minuteur).
    if (enDirect) {
      const duree = v.echauffement ? reglages.reposEchauffement : suite.repos;
      const lance = minuteur.lancer(duree, exId);
      departIphone = duree > 0 && reglages.minuteurIphone === 'auto' ? duree : 0;
      // L'appli va passer derrière Raccourcis : tout doit être écrit avant.
      if (departIphone) await Promise.all([lance, brouillon && ecrireBrouillon(id, $state.snapshot(brouillon))]);
      // Le repos s'affiche en plein écran ; « Voir la séance » le réduit en barre.
      ui.reposPlein = duree > 0;
      if (duree <= 0) enchaineA = Date.now();
    }
    if (records.length) {
      // Le record est marqué sur la ligne ; le message reste court et en bas.
      seriesRecord = [...seriesRecord, serie.id!];
      const temps = enSecondes(exos.get(exId));
      const r = records[0];
      const ancien = r.type === 'reps' || r.type === 'endurance' ? `${r.ancien}${temps ? ' s' : ' reps'}` : `${kg(Math.round(r.ancien * 10) / 10)} kg`;
      // Pendant le repos, le disque l'annonce ; sans repos, un message.
      if (ui.reposPlein) {
        const reps = `${v.reps} ${temps ? 's' : v.reps > 1 ? 'reps' : 'rep'}`;
        ui.exploit = {
          serie: v.charge > 0 ? `${kg(v.charge)} kg` : reps,
          reps: v.charge > 0 ? reps : '',
          avant: r.type === 'unrm' && !estIsolation(exos.get(exId)) ? `max estimé ${nombre(r.valeur, 1)} kg (+${nombre(r.valeur - r.ancien, 1)})` : r.type === 'unrm' ? 'ta meilleure série' : `avant ${ancien}`,
        };
      } else toasts.afficher(`Record : ${serieTexte(v.charge, v.reps, temps)}`, { type: 'record', duree: 3500 });
      vibrer([60, 60, 60, 60, 120]);
    }
    await tick();
    defilerVersFocus();
    // En dernier, encore dans l'élan du tap : iOS refuse d'ouvrir une autre app sans geste.
    if (departIphone) location.href = lienMinuteur(departIphone);
  }

  /** Amène l'exercice actif en haut de l'écran, juste sous l'en-tête. */
  function defilerVersFocus(exId?: number) {
    const cible = () => document.getElementById(exId === undefined || focus?.exId === exId ? 'panneau-actif' : `exo-${exId}`);
    reserverDefilement();
    cible()?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    // Un défilement interrompu (passage dans une autre app, mise en page qui bouge) s'arrête à
    // mi-chemin et coupe le titre : on termine, sauf si l'utilisateur a touché l'écran entre-temps.
    clearTimeout(finDefilement);
    finDefilement = setTimeout(() => cible()?.scrollIntoView({ block: 'start' }), 700);
  }
  let finDefilement: ReturnType<typeof setTimeout> | undefined;
  const laisserDefiler = () => clearTimeout(finDefilement);

  // À l'ouverture d'une séance en direct, l'exercice actif est en haut.
  let centre = false;
  $effect(() => {
    if (centre || !enDirect || !brouillon || !focus || !seriesQ.pret) return;
    centre = true;
    void tick().then(() => defilerVersFocus());
  });

  // Changement d'exercice (superset, exercice fini, ordre modifié) : on l'amène en haut.
  let exoAffiche: number | undefined;
  $effect(() => {
    const exId = focus?.exId;
    if (enDirect && exoAffiche !== undefined && exId !== undefined && exId !== exoAffiche) void tick().then(() => defilerVersFocus());
    exoAffiche = exId;
  });

  // Fin du repos : la série à faire est à l'écran, même si on avait fait défiler la page.
  let enRepos = false;
  $effect(() => {
    const plein = ui.reposPlein;
    if (enRepos && !plein && enDirect) void tick().then(() => defilerVersFocus());
    enRepos = plein;
  });

  /** Insère des séries à faire à un rang donné ; les suivantes gardent leurs valeurs. */
  function inserer(exId: number, position: number, nouvelles: SerieProposee[]) {
    if (!brouillon) return;
    const ls = lignes.get(exId) ?? [];
    const val: Record<number, SerieProposee> = {};
    for (const l of ls) if (!l.serie) val[l.index >= position ? l.index + nouvelles.length : l.index] = { ...l.valeurs };
    nouvelles.forEach((v, i) => (val[position + i] = v));
    brouillon.val[exId] = val;
    brouillon.nb[exId] = ls.length + nouvelles.length;
    sauverBrouillon();
    choix = { exId, index: position };
  }

  const echauffementsAFaire = (exId: number) => (lignes.get(exId) ?? []).filter((l) => !l.serie && l.valeurs.echauffement);

  /** Un tap pose la montée en charge avant la première série ; un second la retire. */
  function basculerMontee(exId: number) {
    if (!brouillon) return;
    const ls = lignes.get(exId) ?? [];
    const dejaLa = echauffementsAFaire(exId);
    if (dejaLa.length) {
      const reste = ls.filter((l) => l.serie || !l.valeurs.echauffement);
      const val: Record<number, SerieProposee> = {};
      reste.forEach((l, i) => {
        if (!l.serie) val[i] = { ...l.valeurs };
      });
      brouillon.val[exId] = val;
      brouillon.nb[exId] = reste.length;
      choix = null;
      sauverBrouillon();
      return;
    }
    const k = ls.findIndex((l) => !l.serie);
    const position = k < 0 ? ls.length : k;
    const but = ls[position]?.valeurs ?? valeurParDefaut(exId, 0);
    const e = exos.get(exId);
    // Muscle déjà travaillé aujourd'hui : un palier de moins.
    const muscles = (x?: Exercice) => [...(x?.musclesPrincipaux ?? []), ...(x?.musclesSecondaires ?? [])];
    const chauds = new Set(seriesPleines(seriesQ.valeur).filter((s) => s.exerciceId !== exId).flatMap((s) => muscles(exos.get(s.exerciceId))));
    const paliers = montee(but.charge, but.reps, { pas: pas(exId), barre: chargeMin(exId), corps: corpsDe(exId), dejaChaud: e?.musclesPrincipaux.some((m) => chauds.has(m)) });
    if (paliers.length === 0) {
      toasts.afficher(but.charge > 0 ? 'Déjà léger : pas besoin d’échauffement' : 'Fais quelques reps faciles pour t’échauffer');
      return;
    }
    inserer(exId, position, paliers.map((p) => ({ ...p, echauffement: true })));
  }

  // ——— La série qu'on vient de faire, corrigeable depuis le repos ———

  let derniereFaite = $state<{ exId: number; id: number } | null>(null);

  /** Dégressive : environ 20 % de moins, enchaînée tout de suite. */
  function degresser(exId: number, s: Serie) {
    const p = pas(exId);
    const charge = Math.max(chargeMin(exId) ?? p, arrondi(Math.floor((s.charge * 0.8) / p + 1e-9) * p));
    const place = validees(exId).length;
    void minuteur.passer();
    ui.reposPlein = false;
    exoCourant = exId;
    inserer(exId, place, [{ charge, reps: Math.max(1, s.reps), echauffement: false, degressive: true }]);
  }

  async function basculerEchec(s: Serie) {
    await modifierSerie(s.id!, { echec: !s.echec });
  }

  $effect(() => {
    const f = derniereFaite;
    const s = f && seriesQ.valeur.find((x) => x.id === f.id);
    if (!enDirect || !f || !s) {
      ui.faite = null;
      return;
    }
    const l = lignes.get(f.exId)?.find((x) => x.serie?.id === s.id);
    ui.faite = {
      texte: `Fait : ${serieTexte(s.charge, s.reps, enSecondes(exos.get(f.exId)))}`,
      echec: !!s.echec && s.reps > 0,
      ...(s.echauffement || s.reps === 0 ? {} : { basculerEchec: () => void basculerEchec(s) }),
      ...(s.echauffement || s.charge <= (chargeMin(f.exId) ?? pas(f.exId)) ? {} : { degressive: () => degresser(f.exId, s) }),
      annuler: () => {
        void minuteur.passer();
        derniereFaite = null;
        if (l) void supprimerLigne(f.exId, l);
      },
    };
  });

  async function supprimerLigne(exId: number, l: Ligne) {
    if (!brouillon) return;
    if (l.serie) {
      const s = await supprimerSerie(l.serie.id!);
      choix = null;
      if (!s) return;
      // La ligne redevient « à faire » : elle garde la charge et les reps qu'on vient d'effacer.
      const nb = brouillon.nb[exId];
      const place = validees(exId).filter((x) => x.id !== s.id).length;
      brouillon.nb[exId] = Math.max(nb ?? 0, lignes.get(exId)?.length ?? 0, place + 1);
      brouillon.val[exId] = { ...brouillon.val[exId], [place]: { charge: s.charge, reps: s.reps, echauffement: s.echauffement, ...(s.degressive ? { degressive: true } : {}) } };
      sauverBrouillon();
      toasts.afficher('Série supprimée', { annuler: () => restaurerSerie(s) });
      return;
    }
    // Série pas encore faite : on la retire du plan.
    // Les suivantes remontent d'un rang en gardant leurs valeurs.
    const ls = lignes.get(exId) ?? [];
    brouillon.nb[exId] = ls.length - 1;
    const nouveau: Record<number, SerieProposee> = {};
    for (const x of ls) if (!x.serie && x.index !== l.index) nouveau[x.index > l.index ? x.index - 1 : x.index] = { ...x.valeurs };
    brouillon.val[exId] = nouveau;
    choix = null;
    sauverBrouillon();
  }

  function ajouterSerie(exId: number) {
    if (!brouillon) return;
    const ls = lignes.get(exId) ?? [];
    const n = ls.length;
    const m = seriesPleines(ls.map((l) => l.valeurs)).findLast((v) => v.reps > 0);
    if (m) (brouillon.val[exId] ??= {})[n] = { charge: m.charge, reps: m.reps, echauffement: false };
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
    if (dernieres[nouveauId] === undefined) dernieres[nouveauId] = await lireDerniere(nouveauId, Date.now() + 60_000, seance?.modeleId);
    choix = null;
    toasts.afficher(`${exos.get(ancien)?.nom ?? 'Exercice'} → ${exos.get(nouveauId)?.nom ?? 'exercice'}`, {
      annuler: async () => {
        await annulerRemplacement(a);
        brouillon = await lireBrouillon(id);
      },
    });
    await tick();
    defilerVersFocus(nouveauId);
  }

  /** Par quoi on a déjà remplacé cet exercice : proposé en premier. */
  const remplacants = live(() => {
    const ancien = remplacement;
    return async () => {
      if (ancien === null) return [];
      const l = await db.seances.filter((s) => s.remplacements?.[ancien] !== undefined).toArray();
      return [...new Set(l.sort((a, b) => b.debut - a.debut).map((s) => s.remplacements![ancien]))].slice(0, 3);
    };
  }, [] as number[]);

  /** Exercice écourté : les séries faites restent, les autres sortent du plan. */
  function arreterLa(exId: number) {
    outils = null;
    if (!brouillon) return;
    const nb = brouillon.nb[exId];
    const val = $state.snapshot(brouillon.val[exId]);
    const n = validees(exId).length;
    const faites = seriesPleines(validees(exId)).length;
    brouillon.nb[exId] = n;
    delete brouillon.val[exId];
    choix = null;
    sauverBrouillon();
    toasts.afficher(`Arrêté à ${faites} série${faites > 1 ? 's' : ''} : ${exos.get(exId)?.nom ?? 'exercice'}`, {
      annuler: () => {
        if (!brouillon) return;
        if (nb === undefined) delete brouillon.nb[exId];
        else brouillon.nb[exId] = nb;
        if (val) brouillon.val[exId] = val;
        sauverBrouillon();
      },
    });
  }

  async function retirer(exId: number) {
    outils = null;
    const a = await retirerExercice(id, exId);
    toasts.afficher(`Retiré : ${exos.get(exId)?.nom ?? 'exercice'}`, { annuler: () => annulerRetrait(a) });
  }

  /** « Terminer » : confirmation s'il reste des séries. */
  function demanderFin() {
    if (restantes > 0) confirmerFin = true;
    else void terminer();
  }

  async function terminer() {
    confirmerFin = false;
    // Les « Annuler » de la séance n'ont plus de sens une fois celle-ci terminée.
    toasts.liste = [];
    await minuteur.passer();
    ui.termineeId = id;
    const garde = await terminerSeance(id);
    if (garde) {
      aller(`/resume/${id}`, true);
      // Copie automatique, une fois le résumé affiché.
      setTimeout(() => void copierIci(), 1500);
    }
    else {
      toasts.afficher('Séance vide : rien n’a été enregistré');
      aller('/', true);
    }
  }

  /** Supprimer la séance : confirmation si quelque chose a été noté. */
  let confirmerAbandon = $state(false);
  function demanderAbandon() {
    if (seriesQ.valeur.length || cardioQ.valeur.length) confirmerAbandon = true;
    else void abandonner();
  }

  async function abandonner() {
    confirmerAbandon = false;
    await minuteur.passer();
    const inst = await supprimerSeance(id);
    aller(enDirect ? '/' : '/historique', true);
    if (inst) toasts.afficher('Séance supprimée', { annuler: () => restaurerSeance(inst) });
  }

  async function changerDate(e: Event) {
    const d = (e.currentTarget as HTMLInputElement).value;
    // iOS laisse choisir une date future malgré la limite du champ.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d > dateLocale()) {
      (e.currentTarget as HTMLInputElement).value = seance?.date ?? '';
      if (d) toasts.afficher('Cette date n’est pas encore passée', { type: 'erreur' });
      return;
    }
    await changerDateSeance(id, d);
    // « La dernière fois » dépend de la date : on la relit.
    dernieres = {};
  }

  const titre = $derived(modeleQ.valeur?.nom ?? 'Séance libre');
  const nbFaites = $derived(seriesPleines(seriesQ.valeur).length);
  /** Séries de travail prévues (validées + à faire), pour « 5/21 séries ». */
  const nbPrevues = $derived.by(() => {
    let n = 0;
    for (const ls of lignes.values()) n += seriesPleines(ls.map((l) => l.valeurs)).length;
    return Math.max(n, nbFaites);
  });

  /** Séries de travail encore à faire. */
  const restantes = $derived.by(() => {
    let n = 0;
    for (const ls of lignes.values()) n += seriesPleines(ls.filter((l) => !l.serie).map((l) => l.valeurs)).length;
    return n;
  });
  const toutFait = $derived(restantes === 0 && nbFaites > 0);

  function estTermine(exId: number): boolean {
    const ls = lignes.get(exId) ?? [];
    return ls.length > 0 && ls.every((l) => l.serie);
  }

  /** Ouvre un exercice replié : sa première série à faire, sinon la première. */
  async function ouvrir(exId: number) {
    const ls = lignes.get(exId) ?? [];
    if (ls.length === 0) return ajouterSerie(exId);
    choix = { exId, index: Math.max(0, ls.findIndex((l) => !l.serie)) };
    await tick();
    defilerVersFocus();
  }

  /** Série équivalente de la dernière fois : même rang, échauffements et travail comptés à part. */
  function precedente(exId: number, ls: Ligne[], l: Ligne): Serie | undefined {
    if (l.valeurs.degressive) return undefined;
    const rang = ls.filter((x) => x.index < l.index && !x.valeurs.degressive && x.valeurs.echauffement === l.valeurs.echauffement).length;
    return dernieres[exId]?.series.filter((x) => x.echauffement === l.valeurs.echauffement)[rang];
  }

  const courte = (v: { charge: number; reps: number }, temps = false) => (v.charge === 0 ? `${v.reps} ${temps ? 's' : 'reps'}` : `${kg(v.charge)} × ${v.reps}${temps ? ' s' : ''}`);
  const nomLigne = (l: Ligne) => (l.valeurs.echauffement ? 'Échauffement' : l.valeurs.degressive ? 'Dégressive' : `Série ${l.numero}`);

  /** Largeur du champ : juste ses chiffres, pour que l'unité reste collée. */
  const largeur = (t: string) => `${t.length - (t.includes(',') ? 0.5 : 0)}ch`;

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
    const materiel = exos.get(f.exId)?.materiel;
    const temps = enSecondes(exos.get(f.exId));
    // Même exercice à la barre : ce qu'il faut changer depuis la série précédente.
    const barre = poidsBarre(materiel);
    const faite = validees(f.exId).at(-1);
    const legende = materiel?.startsWith('Barre') ? legendeCharge(l.valeurs.charge, materiel) : '';
    const enchaine = suiteSuperset(f.exId, l).enchaine;
    const v2 = enchaine === undefined ? undefined : lignes.get(enchaine)?.find((x) => !x.serie)?.valeurs;
    const conseil = conseilPour(f.exId, l);
    ui.ensuite = {
      // Pendant le repos, avant de recharger la barre : c'est là que le conseil sert.
      conseil: conseil ? { raison: conseil.raison, bouton: conseil.bouton, faire: () => suivreConseil(f.exId, conseil) } : undefined,
      puis: v2 ? `${exos.get(enchaine!)?.nom ?? 'Exercice'}, ${serieTexte(v2.charge, v2.reps, enSecondes(exos.get(enchaine!))).replace(/ /g, '\u00a0')}` : undefined,
      numero: nomLigne(l),
      serie: serieTexte(l.valeurs.charge, l.valeurs.reps, temps),
      disques: faite && barre !== undefined ? changerDisques(faite.charge, l.valeurs.charge, barre) : undefined,
      detail: legende ? `${nom}. ${legende}` : nom,
      texte: `${nom}, ${serieTexte(l.valeurs.charge, l.valeurs.reps, temps)}${l.valeurs.echauffement ? ' (échauff.)' : ''}`,
      cible: 'panneau-actif',
    };
  });

  function texteResume(exId: number): string {
    return seriesTexte(validees(exId).filter((s) => !s.echauffement), kg, enSecondes(exos.get(exId)));
  }

  function finSaisie(ev: KeyboardEvent) {
    if (ev.key === 'Enter') (ev.currentTarget as HTMLInputElement).blur();
  }
</script>

<svelte:window
  onpointerdown={() => {
    laisserDefiler();
    deverrouillerAudio();
  }}
/>

{#if seance && brouillon}
  <div class={['page seance', { direct: enDirect, serre: enDirect && !!minuteur.etat && !ui.reposPlein }]}>
    <header class="collant">
      <div class="entete">
        <button class="btn icone discret" aria-label="Retour" onclick={() => (enDirect ? aller('/') : retour('/historique'))}><Icone nom="retour" /></button>
        <div class="flex1 titre">
          <h1>{titre}</h1>
          <div class="petit gris chiffres">
            {#if enDirect}
              {#if minuteur.finiA && maintenant - minuteur.finiA > 15_000 && !minuteur.etat}
                <strong class="fini">Repos fini depuis {formatChrono((maintenant - minuteur.finiA) / 1000)}</strong>, <span class="compte">{nbFaites}/{nbPrevues}</span>
              {:else}
                {formatDuree(maintenant - seance.debut)}, <strong class="compte">{nbFaites}/{nbPrevues}</strong> séries
              {/if}
            {:else}
              {formatDateLongue(seance.date)}, {nbFaites} série{nbFaites > 1 ? 's' : ''}
            {/if}
          </div>
        </div>
        {#if enDirect}
          <button class={['btn', { primaire: toutFait }]} onclick={demanderFin}>Terminer</button>
        {/if}
      </div>
    </header>

    {#if !enDirect}
      <div class="carte ligne">
        <label class="flex1">
          <span class="petit gris">Date de la séance</span>
          <input type="date" value={seance.date} max={dateLocale()} onchange={changerDate} />
        </label>
        <button class="btn" disabled={seriesQ.valeur.length === 0} onclick={() => aller(`/resume/${id}`)}>Résumé</button>
      </div>
    {/if}

    {#each seance.exercices as exId (exId)}
      {const e = $derived(exos.get(exId))}
      {const ls = $derived(lignes.get(exId) ?? [])}
      {const actif = $derived(focus?.exId === exId)}
      {const l = $derived(actif ? ls[focus!.index] : undefined)}
      {const g = $derived(groupeDe(exId))}
      <section class={['exo', { actif, termine: estTermine(exId), lie: !!g, premier: g?.[0] === exId, dernier: g?.at(-1) === exId }]} id={`exo-${exId}`}>
        {#if g?.[0] === exId}<div class="gris titre-superset">Superset</div>{/if}
        <div class={{ panneau: actif }} id={actif ? 'panneau-actif' : undefined}>
          <div class="tete-exo">
            {#if actif}
              <button class="flex1 voir-exo" disabled={!e} aria-label={`${e?.nom ?? 'Exercice supprimé'}, voir l’exercice`} onclick={() => (fiche = exId)}>
                <h2 class="nom">{e?.nom ?? 'Exercice supprimé'}</h2>
                {#if e}<Icone nom="aide" taille={22} />{/if}
              </button>
            {:else}
              <button class="flex1 resume-exo" onclick={() => ouvrir(exId)}>
                <h2 class="nom">{e?.nom ?? 'Exercice supprimé'}</h2>
                <span class={['fait', { court: !ls.some((x) => x.serie) }]}
                  >{ls.some((x) => x.serie) ? texteResume(exId) || 'échauffement fait' : `${ls.length} × ${ls[0]?.valeurs.reps ?? 0}${enSecondes(e) ? ' s' : ''}`}{#if !estTermine(exId) && ls.some((x) => x.serie)}{`, reste ${ls.filter((x) => !x.serie).length}`}{/if}</span
                >
              </button>
            {/if}
            <button class="btn icone discret" aria-label="Options de l’exercice" aria-expanded={outils === exId} onclick={() => (outils = exId)}>
              <Icone nom="points" />
            </button>
          </div>

          {#if l}
            {const charge = $derived(nombre(l.valeurs.charge, 2))}
            {const reps = $derived(String(l.valeurs.reps))}
            {const deja = $derived(dernieres[exId])}
            {const enchaine = $derived(l.serie ? undefined : suiteSuperset(exId, l).enchaine)}
            {const temps = $derived(enSecondes(e))}
            {const suivante = $derived(ls.find((x) => !x.serie))}
            {#if e?.note}<button class="note" onclick={() => (fiche = exId)}>{e.note}</button>{/if}
            <Charge charge={l.valeurs.charge} reps={l.valeurs.reps} materiel={e?.materiel} />
            <div class="tete-panneau">
              <strong>{legendeCharge(l.valeurs.charge, e?.materiel)}</strong>
              <span class="gris">{g ? `Superset, ${nomLigne(l).toLowerCase()}` : nomLigne(l)}{l.serie ? ', déjà faite' : l.valeurs.degressive ? ', sans repos' : ''}</span>
            </div>

            <!-- Au-dessus des ± : quand cette ligne change, seul le dessin bouge. -->
            {const conseil = $derived(conseilPour(exId, l))}
            {const but = $derived(conseil ? null : objectifPour(exId, l))}
            {#if conseil}
              <div class="conseil">
                <span>{conseil.raison}</span>
                <button class="btn" onclick={() => suivreConseil(exId, conseil)}>{conseil.bouton}</button>
              </div>
            {:else if deja && !deja.date && !ls.some((x) => x.serie)}
              <p class="gris but">Première fois : commence léger.</p>
            {:else if but}
              <p class="gris but">{but}</p>
            {/if}

            <div class={['reglages', { corps: l.valeurs.charge === 0 }]}>
            <div class="reglage charge-kg">
              <button class="btn pas" aria-label={`Moins ${nombre(pas(exId), 2)} kg`} onclick={() => ajuster(exId, l, 'charge', -pas(exId))}>−</button>
              <label class={['valeur poids', { long: charge.length > 4 }]}>
                <input
                  inputmode="decimal"
                  enterkeyhint="done"
                  aria-label="Charge en kg"
                  value={charge}
                  style:width={largeur(charge)}
                  onchange={(ev) => saisir(exId, l, 'charge', ev.currentTarget)}
                  onfocus={(ev) => ev.currentTarget.select()}
                  onkeydown={finSaisie}
                />
                <span>kg</span>
              </label>
              <button class="btn pas" aria-label={`Plus ${nombre(pas(exId), 2)} kg`} onclick={() => ajuster(exId, l, 'charge', pas(exId))}>+</button>
            </div>
            <div class="reglage nb-reps">
              <button class="btn pas" aria-label={temps ? '5 secondes de moins' : 'Une rep de moins'} onclick={() => ajuster(exId, l, 'reps', temps ? -5 : -reglages.pasReps)}>−</button>
              <label class="valeur">
                <input
                  inputmode="numeric"
                  enterkeyhint="done"
                  aria-label={temps ? 'Secondes' : 'Répétitions'}
                  value={reps}
                  style:width={largeur(reps)}
                  onchange={(ev) => saisir(exId, l, 'reps', ev.currentTarget)}
                  onfocus={(ev) => ev.currentTarget.select()}
                  onkeydown={finSaisie}
                />
                <span>{temps ? 's' : 'reps'}</span>
              </label>
              <button class="btn pas" aria-label={temps ? '5 secondes de plus' : 'Une rep de plus'} onclick={() => ajuster(exId, l, 'reps', temps ? 5 : reglages.pasReps)}>+</button>
            </div>
            </div>

            <div class={['tableau', { seul: !deja?.date }]}>
              <div class="dates gris" aria-hidden="true">
                <span>{enDirect ? 'Auj.' : 'Fait'}</span>
                {#if deja?.date}<span>{formatDateCourte(deja.date)}</span>{/if}
              </div>
              <div class="series">
                {#each ls as x (x.index)}
                  {const avant = $derived(precedente(exId, ls, x))}
                  {const record = $derived(!!x.serie && seriesRecord.includes(x.serie.id!))}
                  <button
                    class={['rangee', { validee: !!x.serie, 'a-faire': !x.serie && x.index !== l.index, active: x.index === l.index, record, echec: x.serie?.echec }]}
                    aria-current={x.index === l.index ? 'step' : undefined}
                    aria-label={`${nomLigne(x)}, ${serieTexte(x.valeurs.charge, x.valeurs.reps, temps)}, ${x.serie ? 'faite' : 'à faire'}${x.serie?.echec ? ', échec' : ''}${record ? ', record' : ''}`}
                    onclick={() => (choix = { exId, index: x.index })}
                  >
                    <span class="jour">{x.valeurs.echauffement ? 'É ' : x.valeurs.degressive ? 'D ' : ''}{courte(x.valeurs, temps)}</span>
                    {#if deja?.date}<span class="avant">{avant ? courte(avant, temps) : x.valeurs.degressive ? '' : '–'}</span>{/if}
                  </button>
                {/each}
              </div>
            </div>
            {#if l.serie}
              <button class="btn bloc valider" onclick={() => (choix = null)}>{suivante ? `Revenir à ${suivante.valeurs.echauffement ? 'l’échauffement' : suivante.valeurs.degressive ? 'la dégressive' : `la série ${suivante.numero}`}` : 'OK'}</button>
            {:else}
              <button class="btn primaire bloc valider" onclick={() => valider(exId, l)}
                ><span>{l.valeurs.reps === 0 ? 'Noter la barre ratée' : `Valider ${l.valeurs.echauffement ? 'l’échauffement' : l.valeurs.degressive ? 'la dégressive' : `la série ${l.numero}`}`}</span>
                {#if enchaine !== undefined}<span class="puis">puis {exos.get(enchaine)?.nom ?? 'Exercice'}, sans repos</span>{/if}</button
              >
            {/if}

            <div class="ajouts">
              {#if l.serie}
                <!-- Correction après coup. -->
                {#if !suivante}<button class="btn discret ajout" onclick={() => ajouterSerie(exId)}>+ Série</button>{/if}
                {#if l.serie.reps > 0 && !l.serie.echauffement}
                  <button class={['btn discret ajout ech', { rate: l.serie.echec }]} aria-pressed={!!l.serie.echec} onclick={() => basculerEchec(l.serie!)}>Échec</button>
                {/if}
                {#if !l.serie.degressive}
                  <button class={['btn discret ajout ech', { actif: l.valeurs.echauffement }]} aria-pressed={l.valeurs.echauffement} onclick={() => basculerEchauffement(exId, l)}>Échauffement</button>
                {/if}
                <button class="btn discret ajout danger" aria-label="Supprimer la série" onclick={() => supprimerLigne(exId, l)}>Supprimer</button>
              {:else}
                <button class="btn discret ajout" onclick={() => ajouterSerie(exId)}>+ Série</button>
                <button class="btn discret ajout" aria-label="Retirer cette série" onclick={() => supprimerLigne(exId, l)}>− Série</button>
                {#if !ls.some((x) => x.serie && !x.valeurs.echauffement) && l.valeurs.charge > 0}
                  <button class="btn discret ajout" onclick={() => basculerMontee(exId)}>{echauffementsAFaire(exId).length ? '− Échauffement' : '+ Échauffement'}</button>
                {/if}
              {/if}
            </div>
          {/if}
        </div>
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
            <span class="flex1"><span class="gras">{c.type}</span>, {Math.round(c.dureeSec / 60)} min{c.distanceM ? `, ${nombre(c.distanceM / 1000, 2)} km` : ''}</span>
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
        <button class="btn bloc danger discret" onclick={demanderAbandon}>Supprimer la séance</button>
      {:else}
        <button class="btn bloc grand" onclick={() => aller('/historique')}>Fermer</button>
        <button class="btn bloc danger discret" onclick={demanderAbandon}>Supprimer la séance</button>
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
      dejaPris={remplacants.valeur}
      exclus={seance.exercices}
      onchoisir={remplacer}
      onfermer={() => (remplacement = null)}
    />
  {/if}
  {#if lierNouveau !== null}
    <ChoixExercice
      titre="Superset avec…"
      sousTitre={`Enchaîné avec : ${exos.get(lierNouveau)?.nom ?? 'exercice'}`}
      exclus={seance.exercices}
      onchoisir={lierANouveau}
      onfermer={() => (lierNouveau = null)}
    />
  {/if}
  {#if lierAvec !== null}
    {const a = $derived(lierAvec)}
    <div class="fond-feuille" role="presentation" onclick={() => (lierAvec = null)}></div>
    <div class="feuille" role="dialog" aria-modal="true" aria-labelledby="titre-superset">
      <h2 id="titre-superset">Superset avec…</h2>
      <p class="gris">{exos.get(a)?.nom ?? 'Cet exercice'}, puis sans repos :</p>
      <div class="candidats">
        {#each seance.exercices.filter((x) => x !== a && !groupeDe(a)?.includes(x) && !estTermine(x)) as x (x)}
          <button class="btn bloc" onclick={() => lierA(a, x)}>{exos.get(x)?.nom ?? 'Exercice supprimé'}</button>
        {/each}
        <button class="btn bloc" onclick={() => ((lierNouveau = a), (lierAvec = null))}><Icone nom="plus" taille={20} /> Un autre exercice</button>
      </div>
      <button class="btn bloc discret" onclick={() => (lierAvec = null)}>Annuler</button>
    </div>
  {/if}
  {#if fiche !== null && exos.get(fiche)}
    <FicheExercice exercice={exos.get(fiche)!} passages={dernieres[fiche]?.passages} onfermer={() => (fiche = null)} />
  {/if}
  {#if outils !== null}
    {const exId = $derived(outils)}
    {const ls = $derived(lignes.get(exId) ?? [])}
    <div class="fond-feuille" role="presentation" onclick={() => (outils = null)}></div>
    <div class="feuille outils" role="dialog" aria-modal="true" aria-labelledby="titre-outils">
      <h2 id="titre-outils">{exos.get(exId)?.nom ?? 'Exercice supprimé'}</h2>
      <div class="actions">
        <button class="btn" onclick={() => depuisMenu((x) => (remplacement = x))}>Remplacer</button>
        <button class="btn" disabled={blocs(seance.exercices, groupes).length < 2} onclick={() => depuisMenu(() => (reorganiser = true))}>Réordonner</button>
        <button class="btn" onclick={() => depuisMenu((x) => (lierAvec = x))}>Superset avec…</button>
        {#if groupeDe(exId)}<button class="btn" onclick={() => sortir(exId)}>Sortir du superset</button>{/if}
        {#if ls.some((x) => x.serie) && !estTermine(exId)}<button class="btn" onclick={() => arreterLa(exId)}>Je m’arrête là</button>{/if}
        <button class="btn" onclick={() => depuisMenu((x) => (fiche = x))}>Photo et note</button>
      </div>
      <div class="repos">
        <span class="flex1">Repos entre les séries</span>
        <button class="btn" aria-label="Repos −15 s" onclick={() => changerRepos(exId, -15)}>−15</button>
        <span class="chiffres">{formatChrono(reposDe(exId))}</span>
        <button class="btn" aria-label="Repos +15 s" onclick={() => changerRepos(exId, 15)}>+15</button>
      </div>
      <button class="btn bloc danger discret" onclick={() => retirer(exId)}>Retirer l’exercice</button>
      <button class="btn bloc" onclick={() => (outils = null)}>Fermer</button>
    </div>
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
  {#if confirmerAbandon}
    {const n = $derived(seriesQ.valeur.length)}
    <div class="fond-feuille" role="presentation" onclick={() => (confirmerAbandon = false)}></div>
    <div class="feuille" role="dialog" aria-modal="true" aria-labelledby="titre-abandon">
      <h2 id="titre-abandon">Supprimer la séance ?</h2>
      <p class="gris">{n ? `${n} série${n > 1 ? 's' : ''} déjà notée${n > 1 ? 's' : ''} ser${n > 1 ? 'ont' : 'a'} effacée${n > 1 ? 's' : ''}.` : 'Le cardio noté sera effacé.'}</p>
      <button class="btn bloc grand primaire" onclick={() => (confirmerAbandon = false)}>Garder la séance</button>
      <button class="btn bloc grand danger" onclick={abandonner}>Supprimer la séance</button>
    </div>
  {/if}
  {#if reorganiser}
    <Reordonner
      titre="Ordre des exercices"
      elements={blocs(seance.exercices, groupes).map((b) => ({ id: b[0], nom: b.map((x) => exos.get(x)?.nom ?? 'Exercice supprimé').join(' + ') }))}
      onfermer={() => (reorganiser = false)}
      onvalider={async (ordre) => {
        reorganiser = false;
        await ordonnerExercices(id, ordre.flatMap((x) => groupeDe(x) ?? [x]));
      }}
    />
  {/if}
{:else}
  <div class="page"><p class="vide">Chargement…</p></div>
{/if}

<style>
  .seance.direct {
    /* Pas de barre d'onglets : place pour le minuteur en bas. */
    padding-bottom: calc(var(--bas) + 80px);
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
    padding: 0;
    line-height: 1.2;
    font-size: 1.5rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .compte {
    color: var(--texte);
  }
  .seance {
    font-family: var(--police-titre);
    font-size: 1.25rem;
    line-height: 1.25;
  }
  .seance :global(.petit) {
    font-size: 1.15rem;
  }
  .exo {
    border-bottom: 1px solid var(--bord);
  }
  /* Superset : un trait dans la marge relie les exercices enchaînés. */
  .exo.lie {
    position: relative;
  }
  .exo.lie::before {
    content: '';
    position: absolute;
    z-index: 1;
    left: -10px;
    top: 0;
    bottom: -1px;
    width: 4px;
    background: var(--texte);
  }
  .exo.premier::before {
    top: 12px;
  }
  .exo.dernier::before {
    bottom: 12px;
  }
  .titre-superset {
    padding: 10px 0 6px;
  }
  .candidats {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-height: 50vh;
    overflow-y: auto;
  }
  .puis {
    display: block;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 1.15rem;
    font-weight: 500;
  }
  .exo.actif {
    border: 0;
    padding-bottom: 4px;
  }
  .exo,
  .panneau {
    scroll-margin-top: calc(var(--haut) + 72px);
  }
  .tete-exo {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .panneau .nom {
    font-size: 2rem;
    line-height: 1;
    padding: 6px 0;
  }
  .voir-exo {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 48px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--gris);
    text-align: left;
  }
  .voir-exo h2 {
    color: var(--texte);
  }
  .voir-exo :global(svg) {
    flex: none;
  }
  .conseil {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 6px;
    line-height: 1.15;
  }
  .conseil span {
    text-wrap: balance;
  }
  .conseil .btn {
    flex: none;
    min-height: 46px;
  }
  .but {
    margin: 4px 0 0;
  }
  .resume-exo {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    min-height: 56px;
    padding: 14px 0;
    border: 0;
    background: none;
    text-align: left;
  }
  .resume-exo .nom {
    font-size: 1.4rem;
    font-weight: 600;
  }
  .fait {
    flex: 0 1 auto;
    max-width: 55%;
    text-align: right;
    color: var(--gris);
  }
  .fait.court {
    white-space: nowrap;
  }
  .termine .nom {
    color: var(--gris);
  }
  .termine .fait {
    color: var(--texte);
  }
  .panneau .nom {
    color: var(--texte);
  }
  .actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .repos {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
  }
  .tete-panneau {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding-top: 8px;
  }
  .reglage {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 2px;
  }
  .reglages {
    display: flex;
    flex-direction: column;
  }
  /* Hauteur fixe : les boutons ne bougent pas quand le nombre change de taille. */
  .charge-kg {
    height: calc(7.2rem * 1.02);
  }
  /* Sans charge, ce sont les reps qui comptent : elles passent au-dessus, en grand. */
  .corps .nb-reps {
    order: -1;
    height: calc(7.2rem * 1.02);
  }
  .corps .nb-reps .valeur {
    font-size: 7.2rem;
  }
  .corps .charge-kg {
    height: auto;
  }
  .corps .charge-kg .valeur.poids {
    font-size: 2.9rem;
  }
  .note {
    display: block;
    width: 100%;
    margin-top: -4px;
    padding: 0 0 8px;
    border: 0;
    background: none;
    color: var(--texte-2);
    text-align: left;
  }
  .fini {
    color: var(--accent);
  }
  .pas {
    flex: none;
    width: 64px;
    height: 64px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    font-size: 2.1rem;
    line-height: 1;
  }
  .valeur {
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: 6px;
    font-size: 4.4rem;
  }
  .valeur.poids {
    font-size: 7.2rem;
  }
  .valeur.poids.long {
    font-size: 5.7rem;
  }
  .valeur input {
    min-height: 0;
    height: 1.02em;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    text-align: right;
    font-size: inherit;
    font-weight: 800;
    line-height: 1;
  }
  .valeur input:focus {
    outline: 3px solid var(--accent);
  }
  .valeur span {
    font-size: 1.6rem;
  }
  .tableau {
    display: flex;
    gap: 8px;
    margin-top: 10px;
  }
  .dates {
    flex: none;
    width: 52px;
    display: flex;
    flex-direction: column;
    padding-top: 7px;
    line-height: 26px;
    white-space: nowrap;
  }
  .series {
    flex: 1;
    min-width: 0;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .rangee {
    min-height: 60px;
    padding: 4px 0;
    display: flex;
    flex-direction: column;
    border: 0;
    border-top: 3px solid transparent;
    background: none;
    text-align: left;
    line-height: 26px;
    white-space: nowrap;
  }
  .jour {
    font-weight: 700;
    color: var(--texte);
  }
  .a-faire .jour {
    font-weight: 500;
    color: var(--gris);
  }
  .active .jour {
    color: var(--accent);
  }
  .avant {
    color: var(--gris);
  }
  .record .jour {
    align-self: flex-start;
    margin-left: -4px;
    padding: 0 4px;
    border-radius: 3px;
    background: #f2bd1d;
    color: #1b1a19;
  }
  .echec .jour {
    text-decoration: underline wavy var(--orange) 1.5px;
    text-underline-offset: 3px;
  }
  /* Jamais fait : pas de ligne « dernière fois », donc pas de place à lui garder. */
  .tableau.seul .rangee {
    min-height: 40px;
  }
  /* L'exercice en cours occupe tout l'écran : le dessin prend la place qui reste, « Valider »
     et les ± ne bougent donc jamais. En bas dépasse le nom de l'exercice suivant. */
  .direct .panneau {
    display: flex;
    flex-direction: column;
    min-height: calc(100dvh - var(--haut) - var(--bas) - 72px - 34px);
  }
  .direct.serre .panneau {
    min-height: calc(100dvh - var(--haut) - var(--bas) - 72px - 66px);
  }
  .direct .panneau > :global(*) {
    flex: none;
  }
  .direct .panneau > :global(.charge) {
    flex: 1 1 0;
    height: auto;
    min-height: 0;
    max-height: 280px;
  }
  .direct .panneau > .valider {
    margin-top: auto;
  }
  .direct .tableau {
    margin-bottom: 10px;
  }
  /* « Valider » reste toujours à l'écran, au-dessus de la barre de repos s'il y en a une. */
  .direct .valider {
    position: sticky;
    bottom: calc(var(--bas) + 8px);
    z-index: 3;
    box-shadow: 0 0 0 8px var(--fond);
    clip-path: inset(-8px 0 -40px);
  }
  .direct.serre .valider {
    bottom: calc(var(--bas) + 70px);
  }
  .valider {
    flex-direction: column;
    gap: 0;
    padding-block: 2px;
    line-height: 1.1;
    min-height: 68px;
    margin-top: 10px;
    border-radius: 6px;
    font-size: 1.8rem;
    font-weight: 700;
  }
  .ajouts {
    display: flex;
    margin-top: 4px;
  }
  .ajout {
    flex: 1 1 auto;
    padding: 0 6px;
    color: var(--texte-2);
  }
  .ajout.danger {
    color: var(--rouge);
  }
  .ech.actif {
    color: var(--accent);
    background: none;
    border-color: transparent;
    text-decoration: underline;
  }
  .ech.rate {
    color: var(--orange);
    text-decoration: underline;
    text-underline-offset: 4px;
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
    border-radius: var(--rayon) var(--rayon) 0 0;
    background: var(--carte);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .feuille h2 {
    font-size: 1.6rem;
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
  /* Petits iPhone (SE) : tout l'exercice doit tenir au-dessus de « Valider ». */
  @media (max-width: 360px), (max-height: 700px) {
    .panneau .nom {
      font-size: 1.8rem;
      padding: 0;
    }
    .pas {
      width: 56px;
      height: 56px;
    }
    .valeur {
      font-size: 3.4rem;
    }
    .valeur.poids {
      font-size: 4.8rem;
    }
    .valeur.poids.long {
      font-size: 4.2rem;
    }
    .charge-kg,
    .corps .nb-reps {
      height: calc(4.8rem * 1.02);
    }
    .corps .nb-reps .valeur {
      font-size: 4.8rem;
    }
    .corps .charge-kg .valeur.poids {
      font-size: 2.4rem;
    }
    .tableau {
      margin-top: 4px;
    }
    .valider {
      min-height: 56px;
      margin-top: 4px;
    }
  }
</style>
