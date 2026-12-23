// Logique de calcul pure (sans base de données), entièrement testée.
// Règle d'or : les séries d'échauffement sont exclues de TOUS les calculs.

import type { Exercice, Muscle, Serie, SerieProposee } from './types';
import { ajouterJours, debutAnnee, debutMois, debutSemaine, ecartJours } from './dates';

/** Séries de travail uniquement (échauffements exclus). */
export function seriesTravail<T extends Pick<Serie, 'echauffement'>>(series: T[]): T[] {
  return series.filter((s) => !s.echauffement);
}

/**
 * Séries « pleines » : ni échauffement, ni dégressive. Ce sont elles qu'on compte, qu'on
 * compare et qui font les records ; une dégressive n'ajoute que des kg soulevés.
 */
export function seriesPleines<T extends Pick<Serie, 'echauffement' | 'degressive'>>(series: T[]): T[] {
  return series.filter((s) => !s.echauffement && !s.degressive);
}

/**
 * Max estimé (formule de Brzycki), uniquement pour 1 à 10 répétitions : elle rejoint la
 * charge réelle à 1 rep, là où Epley fait un saut (95 × 2 y battait un vrai 100 × 1).
 * Renvoie null hors de cette plage (estimation peu fiable) ou si charge nulle.
 */
export function unRM(charge: number, reps: number): number | null {
  if (reps < 1 || reps > 10 || charge <= 0) return null;
  return (charge * 36) / (37 - reps);
}

/**
 * Niveau d'une série, pour en comparer deux : charge et reps ensemble, sans limite de reps.
 * `corps` : poids du corps, à ajouter quand la charge est un lest (tractions, dips).
 */
export function niveau(s: { charge: number; reps: number }, corps = 0): number {
  const total = s.charge + corps;
  if (total === 0) return s.reps;
  return s.reps <= 0 ? 0 : (unRM(total, s.reps) ?? total * (1 + s.reps / 30));
}

/** Poids du corps à compter pour un exercice (0 si la charge n'est pas un lest). */
export const corpsPour = (e: Pick<Exercice, 'materiel'> | undefined, poids: number): number => (e?.materiel === 'Poids du corps' ? poids : 0);

/** Exercices tenus dans le temps : leurs « reps » sont des secondes. */
export const enSecondes = (e?: Pick<Exercice, 'nom'>): boolean => /gainage|planche|^chaise|suspension à la barre|marche du fermier|isométri/i.test(e?.nom ?? '');

/**
 * Nombre de fois où la charge notée est soulevée à chaque rep : 2 aux haltères
 * (charge notée par haltère ; à un bras, les reps sont faites de chaque côté),
 * sauf pour les exercices qui se font avec un seul haltère tenu à deux mains.
 */
export function nbCharges(e?: Pick<Exercice, 'nom' | 'materiel'>): number {
  return e?.materiel === 'Haltères' && !/goblet|gobelet|sumo haltère|pull-?over|derri[eè]re la t[eê]te/i.test(e.nom) ? 2 : 1;
}

/** Volume = Σ charge × reps des séries de travail, les deux haltères comptés, exercices en secondes exclus. */
export function volume(
  series: Pick<Serie, 'exerciceId' | 'charge' | 'reps' | 'echauffement'>[],
  exercices: Map<number, Pick<Exercice, 'nom' | 'materiel'>>,
): number {
  return seriesTravail(series).reduce((t, s) => {
    const e = exercices.get(s.exerciceId);
    // Des secondes multipliées par des kilos ne font pas des kilos soulevés.
    return enSecondes(e) ? t : t + s.charge * s.reps * nbCharges(e);
  }, 0);
}

/**
 * Séries pas encore faites qui doivent suivre la modification d'une série : celles
 * d'après qui prévoyaient la même charge (et les mêmes reps, pour les reps). Une
 * pyramide ou une valeur choisie à la main sur la ligne ne bouge pas.
 */
export function suiveurs<L extends { index: number; serie?: unknown; valeurs: SerieProposee }>(
  lignes: L[],
  index: number,
  avant: { charge: number; reps: number },
  champ: 'charge' | 'reps',
): L[] {
  return lignes.filter(({ index: i, serie, valeurs: v }) => {
    const choisie = v.propose !== undefined && v.propose[champ] !== v[champ];
    return i > index && !serie && !v.echauffement && !v.degressive && !choisie && v.charge === avant.charge && (champ === 'charge' || v.reps === avant.reps);
  });
}

export const REPS_RECORDS = [1, 3, 5, 8, 10] as const;

export type TypeRecord = 'charge' | 'unrm' | 'reps' | 'endurance' | `rm${(typeof REPS_RECORDS)[number]}`;

export interface Record {
  type: TypeRecord;
  libelle: string;
  valeur: number;
  /** Série qui détient le record. */
  serie: Serie;
}

export function libelleRecord(type: TypeRecord): string {
  if (type === 'charge') return 'Charge max';
  if (type === 'unrm') return 'Max estimé (1 rep)';
  if (type === 'reps') return 'Reps max (poids du corps)';
  if (type === 'endurance') return 'Plus de reps à cette charge';
  const n = Number(type.slice(2));
  return `Meilleure charge à ${n} rep${n > 1 ? 's' : ''}`;
}

/**
 * Records d'un ensemble de séries (en général : toutes les séries d'un exercice).
 * - Charge max ;
 * - meilleur 1RM estimé ;
 * - meilleure charge à 1, 3, 5, 8 et 10 reps (série d'au moins N reps) ;
 * - reps max quand la charge vaut 0 (exercice au poids du corps).
 * À égalité, la série la plus ancienne garde le record ; pour la charge max, celle qui a le plus de reps.
 */
export function records(series: Serie[]): Map<TypeRecord, Record> {
  const res = new Map<TypeRecord, Record>();
  const garder = (type: TypeRecord, valeur: number, serie: Serie) => {
    const actuel = res.get(type);
    const egal = !!actuel && valeur === actuel.valeur;
    const mieux = egal && type === 'charge' && serie.reps !== actuel.serie.reps ? serie.reps > actuel.serie.reps : egal && serie.faiteA < actuel.serie.faiteA;
    if (!actuel || valeur > actuel.valeur || mieux) {
      res.set(type, { type, libelle: libelleRecord(type), valeur, serie });
    }
  };
  for (const s of seriesPleines(series)) {
    if (s.reps <= 0) continue;
    if (s.charge > 0) {
      garder('charge', s.charge, s);
      const e = unRM(s.charge, s.reps);
      if (e !== null) garder('unrm', e, s);
      for (const n of REPS_RECORDS) if (s.reps >= n) garder(`rm${n}`, s.charge, s);
    } else {
      garder('reps', s.reps, s);
    }
  }
  return res;
}

export interface RecordBattu {
  type: TypeRecord;
  libelle: string;
  valeur: number;
  ancien: number;
}

/**
 * Records battus par une nouvelle série par rapport à l'historique (séries
 * antérieures du même exercice). Un record n'est « battu » que s'il existait
 * déjà une valeur pour ce type : la toute première série ne déclenche rien.
 * `anterieur` : séries des séances précédentes. Un type de record qui n'y existe
 * pas encore n'est pas battu (la première séance fixe la référence).
 */
export function recordsBattus(nouvelle: Serie, historique: Serie[], anterieur: Serie[] = historique): RecordBattu[] {
  if (nouvelle.echauffement || nouvelle.degressive) return [];
  const avant = records(historique);
  const reference = anterieur === historique ? avant : records(anterieur);
  const apres = records([nouvelle]);
  const res: RecordBattu[] = [];
  // Pour les records « charge à N reps », seul le N le plus proche (≤ reps) est
  // signalé : 82,5×8 bat le record à 8 reps, inutile d'annoncer aussi 1, 3 et 5.
  const nPertinent = Math.max(0, ...REPS_RECORDS.filter((n) => n <= nouvelle.reps));
  for (const [type, r] of apres) {
    if (type.startsWith('rm') && Number(type.slice(2)) !== nPertinent) continue;
    const ancien = avant.get(type);
    if (ancien && reference.has(type) && r.valeur > ancien.valeur + 1e-9) {
      res.push({ type, libelle: r.libelle, valeur: r.valeur, ancien: ancien.valeur });
    }
  }
  // Au-delà de 10 reps, rien d'autre ne verrait le progrès : plus de reps que jamais à cette charge (ou plus lourd).
  if (res.length === 0 && nouvelle.reps > 10 && nouvelle.charge > 0) {
    const meilleur = (l: Serie[]) => Math.max(0, ...seriesPleines(l).filter((s) => s.charge >= nouvelle.charge).map((s) => s.reps));
    const ancien = meilleur(historique);
    // Sous une meilleure série passée (25 × 11 après 27,5 × 10), ce n'est pas un record.
    const sommet = Math.max(0, ...seriesPleines(historique).map((s) => niveau(s)));
    if (ancien > 0 && meilleur(anterieur) > 0 && nouvelle.reps > ancien && niveau(nouvelle) > sommet) res.push({ type: 'endurance', libelle: libelleRecord('endurance'), valeur: nouvelle.reps, ancien });
  }
  // Ordre d'importance : 1RM, charge max, puis le RM à plus de reps.
  const rang = (t: TypeRecord) =>
    t === 'unrm' ? 0 : t === 'charge' ? 1 : t === 'reps' || t === 'endurance' ? 2 : 100 - Number(t.slice(2));
  return res.sort((a, b) => rang(a.type) - rang(b.type));
}

/**
 * Records battus pendant une séance : chaque série de travail est comparée à
 * tout ce qui la précède (séances antérieures et séries précédentes de la même
 * séance). On garde, par exercice et par type, la meilleure valeur atteinte.
 */
export function recordsDeSeance(seriesSeance: Serie[], historiqueAnterieur: Serie[]): (RecordBattu & { exerciceId: number })[] {
  const parExo = new Map<number, Serie[]>();
  for (const s of historiqueAnterieur) {
    const l = parExo.get(s.exerciceId) ?? [];
    l.push(s);
    parExo.set(s.exerciceId, l);
  }
  const meilleurs = new Map<string, RecordBattu & { exerciceId: number }>();
  const tri = [...seriesSeance].sort((a, b) => a.faiteA - b.faiteA || a.ordre - b.ordre);
  for (const s of tri) {
    const hist = parExo.get(s.exerciceId) ?? [];
    for (const r of recordsBattus(s, hist, historiqueAnterieur.filter((x) => x.exerciceId === s.exerciceId))) {
      const cle = `${s.exerciceId}:${r.type}`;
      const deja = meilleurs.get(cle);
      if (!deja) meilleurs.set(cle, { ...r, exerciceId: s.exerciceId });
      else if (r.valeur > deja.valeur) meilleurs.set(cle, { ...deja, valeur: r.valeur });
    }
    hist.push(s);
    parExo.set(s.exerciceId, hist);
  }
  return [...meilleurs.values()];
}

/**
 * Séries effectives par muscle : 1 pour chaque muscle principal, 0,5 pour
 * chaque muscle secondaire, séries de travail uniquement.
 */
export function seriesParMuscle(
  series: Pick<Serie, 'exerciceId' | 'echauffement' | 'degressive' | 'reps'>[],
  exercices: Map<number, Pick<Exercice, 'musclesPrincipaux' | 'musclesSecondaires'>>,
): Map<Muscle, number> {
  const res = new Map<Muscle, number>();
  for (const s of seriesPleines(series)) {
    if (s.reps <= 0) continue;
    const e = exercices.get(s.exerciceId);
    if (!e) continue;
    for (const m of e.musclesPrincipaux) res.set(m, (res.get(m) ?? 0) + 1);
    for (const m of e.musclesSecondaires) {
      if (e.musclesPrincipaux.includes(m)) continue;
      res.set(m, (res.get(m) ?? 0) + 0.5);
    }
  }
  return res;
}

/**
 * Séries par muscle regroupées par semaine (lundi → dimanche, heure locale).
 * `dateDeSeance` donne la date locale (AAAA-MM-JJ) de chaque séance.
 */
export function seriesParMuscleParSemaine(
  series: Pick<Serie, 'exerciceId' | 'echauffement' | 'degressive' | 'reps' | 'seanceId'>[],
  exercices: Map<number, Pick<Exercice, 'musclesPrincipaux' | 'musclesSecondaires'>>,
  dateDeSeance: Map<number, string>,
): Map<string, Map<Muscle, number>> {
  const parSemaine = new Map<string, typeof series>();
  for (const s of series) {
    const date = dateDeSeance.get(s.seanceId);
    if (!date) continue;
    const sem = debutSemaine(date);
    const l = parSemaine.get(sem) ?? [];
    l.push(s);
    parSemaine.set(sem, l);
  }
  const res = new Map<string, Map<Muscle, number>>();
  for (const [sem, l] of parSemaine) res.set(sem, seriesParMuscle(l, exercices));
  return res;
}

/** Séries par muscle et par semaine : effet visible dès 4, repère courant 10 à 20, rendement qui baisse au-delà. */
export const EFFET_MIN = 4;
export const CIBLE_MIN = 10;
export const CIBLE_MAX = 20;
export const EXCES = 30;

/** Au-delà, c'est presque sûrement une faute de frappe (8000 kg au lieu de 80). */
export const CHARGE_MAX = 700;
export const REPS_MAX = 100;
/** Au poids du corps, la colonne « reps » sert aussi aux secondes de gainage. */
export const REPS_MAX_CORPS = 600;

/** Message d'erreur si la valeur saisie est impossible, sinon null. */
export function erreurSaisie(champ: 'charge' | 'reps', n: number, materiel?: string, repsMin = 1, secondes = false): string | null {
  if (!Number.isFinite(n)) return 'Tape un nombre';
  if (champ === 'charge') return n < 0 || n > CHARGE_MAX ? `La charge doit être entre 0 et ${CHARGE_MAX} kg` : null;
  const max = secondes || materiel === 'Poids du corps' ? REPS_MAX_CORPS : REPS_MAX;
  return Math.round(n) < repsMin || n > max ? `${secondes ? 'Les secondes' : 'Les reps'} doivent être entre ${repsMin} et ${max}` : null;
}

/** Valeurs proposées par défaut pour un exercice jamais fait. */
export function valeursParDefaut(materiel?: string): SerieProposee {
  if (materiel === 'Poids du corps' || materiel === 'Élastique' || materiel === 'Autre') return { charge: 0, reps: 10, echauffement: false };
  if (materiel === 'Barre') return { charge: 20, reps: 10, echauffement: false };
  return { charge: 10, reps: 10, echauffement: false };
}

/**
 * Pré-remplissage : la série n reprend la série n de la dernière fois ; s'il y a
 * plus de séries aujourd'hui, on reprend la dernière série de la dernière fois.
 * `repsVisees` (réglage du modèle) est l'objectif : fait 8, 8, 7 pour 8 visées, on propose 8, 8, 8. Loin du compte
 * (3 reps ou plus), on repart de ce qui a été fait. `haut` : reps à atteindre avant de monter, si c'est plus que visé.
 * `derniereFois` = séries de la dernière séance où l'exercice a été fait, dans l'ordre.
 */
export function preRemplir(derniereFois: Pick<Serie, 'charge' | 'reps' | 'echauffement' | 'ordre'>[], index: number, materiel?: string, repsVisees?: number, haut = repsVisees): SerieProposee {
  if (derniereFois.length === 0) return { ...valeursParDefaut(materiel), ...(repsVisees ? { reps: repsVisees } : {}) };
  const tri = [...derniereFois].sort((a, b) => a.ordre - b.ordre);
  const s = tri[Math.min(index, tri.length - 1)];
  // Au-delà des séries de la dernière fois, la série reprise est toujours une série de travail.
  const echauffement = index < tri.length ? s.echauffement : false;
  // Une barre ratée (0 rep) n'est pas un objectif : on repart de la meilleure série de ce jour-là.
  const reps = s.reps > 0 ? s.reps : Math.max(1, ...tri.filter((x) => !x.echauffement).map((x) => x.reps));
  if (echauffement || !repsVisees) return { charge: s.charge, reps, echauffement };
  // Série lourde puis plus légères : les reps de chacune sont voulues.
  const melange = tri.some((x) => !x.echauffement && x.charge !== s.charge);
  const vise = reps >= repsVisees ? Math.min(reps, Math.max(repsVisees, haut ?? 0)) : !melange && repsVisees - reps <= 2 ? repsVisees : reps;
  return { charge: s.charge, reps: vise, echauffement };
}

export interface PointDate {
  date: string;
  valeur: number;
}

/**
 * Moyenne mobile sur 7 jours : pour chaque jour où il y a une mesure, moyenne
 * de toutes les mesures des 7 derniers jours (le jour même et les 6 précédents).
 */
export function moyenneMobile7j(points: PointDate[]): PointDate[] {
  const tri = [...points].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const res: PointDate[] = [];
  let i = 0; // première mesure de la fenêtre
  for (let j = 0; j < tri.length; j++) {
    const jour = tri[j].date;
    if (tri[j + 1]?.date === jour) continue;
    const debut = ajouterJours(jour, -6);
    while (tri[i].date < debut) i++;
    let somme = 0;
    for (let k = i; k <= j; k++) somme += tri[k].valeur;
    res.push({ date: jour, valeur: somme / (j - i + 1) });
  }
  return res;
}

export type Granularite = 'semaine' | 'mois' | 'annee';

export function cleDePeriode(date: string, g: Granularite): string {
  return g === 'semaine' ? debutSemaine(date) : g === 'mois' ? debutMois(date) : debutAnnee(date);
}

/** Regroupe des points datés par période et garde le maximum de chaque période. */
export function maxParPeriode(points: PointDate[], g: Granularite): PointDate[] {
  const m = new Map<string, number>();
  for (const p of points) {
    const cle = cleDePeriode(p.date, g);
    m.set(cle, Math.max(m.get(cle) ?? -Infinity, p.valeur));
  }
  return [...m.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, valeur]) => ({ date, valeur }));
}

/**
 * Courbes d'un exercice : charge max et meilleur 1RM estimé par période, plus
 * les répétitions max des séries au poids du corps (charge 0), pour que les
 * tractions ou les dips ne tracent pas une ligne plate à 0 kg.
 * `dateDeSeance` donne la date locale de chaque séance.
 */
export function courbesExercice(series: Serie[], dateDeSeance: Map<number, string>, g: Granularite) {
  const charges: PointDate[] = [];
  const unrms: PointDate[] = [];
  const reps: PointDate[] = [];
  for (const s of seriesPleines(series)) {
    const date = dateDeSeance.get(s.seanceId);
    if (!date || s.reps <= 0) continue;
    if (s.charge > 0) charges.push({ date, valeur: s.charge });
    else reps.push({ date, valeur: s.reps });
    const e = unRM(s.charge, s.reps);
    if (e !== null) unrms.push({ date, valeur: e });
  }
  return { chargeMax: maxParPeriode(charges, g), unRM: maxParPeriode(unrms, g), repsMax: maxParPeriode(reps, g) };
}

// ——— Records affichés (dédoublonnés) ———

export interface RecordAffiche extends Record {
  /** Valeur du record précédent (avant la séance qui détient le record). */
  precedent?: number;
}

/**
 * Records à afficher pour un exercice, sans doublons :
 * - « charge à 1 rep » est toujours égale à la charge max : jamais affichée ;
 * - « charge à N reps » est masquée si une valeur à plus de reps est identique
 *   (82,5 kg à 8 reps implique 82,5 kg à 5 reps) ou si la série de la charge max
 *   comptait déjà au moins N reps ;
 * - le max estimé est masqué s'il vaut la charge max (série d'une seule rep).
 * Chaque record porte la valeur précédente (records des séances antérieures).
 */
export function recordsAffiches(series: Serie[]): RecordAffiche[] {
  const tous = records(series);
  const res: RecordAffiche[] = [];
  const charge = tous.get('charge');
  const reps = tous.get('reps');
  if (charge) res.push(charge);
  const unrm = tous.get('unrm');
  if (unrm && !(charge && Math.abs(unrm.valeur - charge.valeur) < 1e-9)) res.push(unrm);
  let plusGrand: number | undefined;
  const rms: Record[] = [];
  for (const n of [...REPS_RECORDS].reverse()) {
    if (n === 1) continue;
    const r = tous.get(`rm${n}`);
    if (!r) continue;
    const doublon =
      (plusGrand !== undefined && Math.abs(plusGrand - r.valeur) < 1e-9) ||
      (charge !== undefined && Math.abs(charge.valeur - r.valeur) < 1e-9 && charge.serie.reps >= n);
    plusGrand = r.valeur;
    if (!doublon) rms.push(r);
  }
  res.push(...rms.reverse());
  if (reps) res.push(reps);
  for (const r of res) {
    const avant = records(series.filter((s) => s.faiteA < r.serie.faiteA && s.seanceId !== r.serie.seanceId)).get(r.type);
    if (avant && avant.valeur !== r.valeur) (r as RecordAffiche).precedent = avant.valeur;
  }
  return res;
}

// ——— Tendance d'un exercice ———

/**
 * Ce qui est mesuré :
 * - unrm : max estimé (séries de 1 à 10 reps) ;
 * - serie : meilleure série (charge, puis reps) pour les exercices faits
 *   surtout au-delà de 10 reps (mollets, élévations…), où le max estimé ne
 *   s'applique pas : « 12 kg × 14 » puis « +2 reps » ; aussi pour les tractions et dips lestés ;
 * - reps : répétitions max (poids du corps sans lest, élastique).
 */
export type MesureTendance = 'unrm' | 'serie' | 'reps';

export interface SerieSimple {
  charge: number;
  reps: number;
}

export interface Tendance {
  mesure: MesureTendance;
  /** Meilleure valeur des 4 dernières semaines (jusqu'à la dernière séance de l'exercice). */
  actuel: number;
  /** Écart avec les 4 semaines précédentes (undefined s'il n'y a rien à comparer). */
  ecart4?: number;
  /** Écart avec la même fenêtre 12 semaines plus tôt. */
  ecart12?: number;
  sens: 'hausse' | 'baisse' | 'stable';
  /** Meilleure valeur par semaine sur 12 semaines (null : semaine sans séance). */
  points: (number | null)[];
  /** Dates (AAAA-MM-JJ) de la première et de la dernière séance de l'exercice. */
  premiere: string;
  derniere: string;
  /** Écart avec la toute première séance (undefined s'il n'y en a qu'une). */
  ecartDebut?: number;
  serieDebut?: SerieSimple;
  /** Mesure « serie » : meilleure série actuelle et celles de référence. */
  serie?: SerieSimple;
  serie4?: SerieSimple;
  serie12?: SerieSimple;
}

/**
 * Mode de suivi d'un exercice d'après son matériel et ses 4 dernières semaines.
 * - élastique : reps ;
 * - poids du corps : reps, ou meilleure série si plus de la moitié sont lestées ;
 * - isolation (élévations, curls…) : meilleure série, un max n'y a pas de sens ;
 * - autre : max estimé si au moins la moitié des séries chargées sont à 10 reps
 *   ou moins, sinon meilleure série.
 */
export function modeTendance(series: Serie[], dateDeSeance: Map<number, string>, materiel?: string, isolation = false): MesureTendance {
  const travail = seriesPleines(series).filter((s) => s.reps > 0 && dateDeSeance.has(s.seanceId));
  if (materiel === 'Élastique') return 'reps';
  const derniere = travail.reduce((m, s) => (dateDeSeance.get(s.seanceId)! > m ? dateDeSeance.get(s.seanceId)! : m), '');
  const debut = derniere ? ajouterJours(derniere, -27) : '';
  const recentes = travail.filter((s) => dateDeSeance.get(s.seanceId)! >= debut);
  const chargees = recentes.filter((s) => s.charge > 0);
  if (materiel === 'Poids du corps') return chargees.length * 2 > recentes.length ? 'serie' : 'reps';
  if (chargees.length === 0) return travail.some((s) => s.charge > 0) ? (isolation ? 'serie' : 'unrm') : 'reps';
  return !isolation && chargees.filter((s) => s.reps <= 10).length * 2 >= chargees.length ? 'unrm' : 'serie';
}

/**
 * Tendance d'un exercice, façon « Tendances » d'Apple Forme : on compare la
 * meilleure performance des 4 dernières semaines à celle des 4 semaines
 * d'avant (et de 12 semaines avant). Une variation de moins de 1 % est « stable ».
 * Sans `mesure`, elle est choisie par `modeTendance`.
 */
export function tendance(
  series: Serie[],
  dateDeSeance: Map<number, string>,
  opts: { mesure?: MesureTendance; materiel?: string; isolation?: boolean } = {},
): Tendance | null {
  const mesure = opts.mesure ?? modeTendance(series, dateDeSeance, opts.materiel, opts.isolation);
  const travail = seriesPleines(series).filter((s) => s.reps > 0 && dateDeSeance.has(s.seanceId));
  // Valeur de chaque série selon la mesure (null : série ignorée).
  const valeur = (s: Serie): number | null => {
    if (mesure === 'unrm') return unRM(s.charge, s.reps);
    if (mesure === 'serie') return s.charge > 0 ? niveau(s) : null;
    return s.charge === 0 || opts.materiel === 'Élastique' ? s.reps : null;
  };
  const points: (PointDate & { serie: Serie })[] = [];
  for (const s of travail) {
    const v = valeur(s);
    if (v !== null) points.push({ date: dateDeSeance.get(s.seanceId)!, valeur: v, serie: s });
  }
  if (points.length === 0) return null;
  // Toutes les séances comptent pour les dates, même celles que la mesure ignore (plus de 10 reps).
  const jours = travail.map((s) => dateDeSeance.get(s.seanceId)!).sort();
  const premiere = jours[0];
  const derniere = jours[jours.length - 1];
  const meilleur = (finIncluse: string) => {
    const debut = ajouterJours(finIncluse, -27);
    let m: (typeof points)[number] | undefined;
    for (const p of points) if (p.date >= debut && p.date <= finIncluse && (!m || p.valeur > m.valeur)) m = p;
    return m;
  };
  // Rien de mesurable récemment : on remonte à la dernière séance mesurable.
  const a = meilleur(derniere) ?? meilleur(points.reduce((m, p) => (p.date > m ? p.date : m), points[0].date))!;
  const a4 = meilleur(ajouterJours(derniere, -28));
  const a12 = meilleur(ajouterJours(derniere, -84));
  const p0 = points.reduce((m, p) => (p.date < m ? p.date : m), points[0].date);
  const debut0 = p0 < derniere ? points.filter((p) => p.date === p0).reduce((m, p) => (p.valeur > m.valeur ? p : m)) : undefined;
  const simple = (p?: { serie: Serie }) => (p ? { charge: p.serie.charge, reps: p.serie.reps } : undefined);
  let actuel = a.valeur;
  let ecart4 = a4 === undefined ? undefined : a.valeur - a4.valeur;
  let ecart12 = a12 === undefined ? undefined : a.valeur - a12.valeur;
  let ecartDebut = debut0 === undefined ? undefined : a.valeur - debut0.valeur;
  let sens: Tendance['sens'];
  const ref = ecart4 ?? ecart12;
  if (mesure === 'serie') {
    // Écart lisible : en kg si la charge a changé, sinon en reps.
    const r = a4 ?? a12;
    actuel = a.serie.charge;
    const ecart = (b?: { serie: Serie }) =>
      b === undefined ? undefined : b.serie.charge !== a.serie.charge ? a.serie.charge - b.serie.charge : a.serie.reps - b.serie.reps;
    ecart4 = ecart(a4);
    ecart12 = ecart(a12);
    ecartDebut = ecart(debut0);
    sens = !r || Math.abs(r.valeur - a.valeur) < 1e-9 ? 'stable' : a.valeur > r.valeur ? 'hausse' : 'baisse';
    // Plus lourd mais nettement moins de reps (ou l'inverse) : ni mieux ni moins bien.
    if ((ecart(r) ?? 0) * (sens === 'baisse' ? -1 : 1) < 0) sens = 'stable';
  } else {
    const seuil = mesure === 'reps' ? 0.5 : Math.max(0.01 * actuel, 0.25);
    sens = ref === undefined || Math.abs(ref) < seuil ? 'stable' : ref > 0 ? 'hausse' : 'baisse';
  }
  // Mini-courbe : meilleure valeur par semaine (pour « serie », un max estimé
  // sans limite de reps, qui donne la bonne forme de courbe).
  const forme = (p: (typeof points)[number]) => (mesure === 'serie' ? p.serie.charge * (1 + p.serie.reps / 30) : p.valeur);
  const lundi = debutSemaine(derniere);
  const hebdo: (number | null)[] = [];
  for (let i = 11; i >= 0; i--) {
    const debut = ajouterJours(lundi, -7 * i);
    const fin = ajouterJours(debut, 6);
    let m: number | null = null;
    for (const p of points) if (p.date >= debut && p.date <= fin) m = Math.max(m ?? -Infinity, forme(p));
    hebdo.push(m);
  }
  return {
    mesure,
    actuel,
    ecart4,
    ecart12,
    sens,
    points: hebdo,
    premiere,
    derniere,
    ecartDebut,
    ...(mesure === 'serie' ? { serie: simple(a), serie4: simple(a4), serie12: simple(a12), serieDebut: simple(debut0) } : {}),
  };
}

// ——— Prochaine séance ———

/**
 * Modèle à proposer sur l'accueil : le plus en retard sur son propre rythme (nombre de
 * séances depuis la dernière fois ÷ intervalle habituel), sur les 24 dernières séances.
 * Un écart (un Push à la place de Legs) ne fait donc oublier aucun modèle, et un cycle
 * A-B-A-C est suivi. Tant que tout n'a pas été fait une fois : l'ordre de la liste.
 * - `modeles` : identifiants des modèles, dans l'ordre de la liste ;
 * - `faits` : modèles des séances terminées, de la plus ancienne à la plus récente.
 */
export function modeleSuivant(modeles: number[], faits: number[]): number | undefined {
  const h = faits.filter((id) => modeles.includes(id)).slice(-24);
  const dernier = h.at(-1);
  if (dernier === undefined) return modeles[0];
  if (h.length >= 3 && h.every((id) => id === dernier)) return dernier;
  const k = modeles.indexOf(dernier);
  const ordre = [...modeles.slice(k + 1), ...modeles.slice(0, k)];
  if (h.length < modeles.length) {
    const jamais = ordre.find((m) => !h.includes(m));
    if (jamais !== undefined) return jamais;
  }
  let choix: number | undefined;
  let retard = 0;
  for (const m of ordre) {
    const rangs = h.flatMap((x, i) => (x === m ? [i] : []));
    if (rangs.length === 0) continue;
    const depuis = h.length - rangs[rangs.length - 1];
    const rythme = rangs.length > 1 ? (rangs[rangs.length - 1] - rangs[0]) / (rangs.length - 1) : modeles.length;
    if (depuis / rythme > retard + 1e-9) {
      retard = depuis / rythme;
      choix = m;
    }
  }
  return choix ?? ordre[0] ?? dernier;
}

// ——— Texte compact d'une liste de séries ———

/**
 * « 80 kg × 8, 8, 7 ; 82,5 kg × 6 » : les séries consécutives à la même charge
 * sont regroupées ; identiques, elles s'écrivent « 4 × 8 à 78,75 kg ».
 * Au poids du corps : « 10, 9, 8 reps » ou « 3 × 10 reps ». Dégressive : « 80 kg × 8 puis 60 kg × 6 ».
 */
export function seriesTexte(series: (SerieSimple & { degressive?: boolean; echec?: boolean })[], fmt: (n: number) => string = (n) => String(n), temps = false): string {
  const groupes: { charge: number; reps: string[]; degressive: boolean }[] = [];
  for (const s of series) {
    const r = `${s.reps}${s.echec ? ' (échec)' : ''}`;
    const g = groupes.at(-1);
    if (g && g.charge === s.charge && !s.degressive && !g.degressive) g.reps.push(r);
    else groupes.push({ charge: s.charge, reps: [r], degressive: !!s.degressive });
  }
  const unite = (g: { reps: string[] }) => (temps ? ' s' : g.reps.length === 1 && Number.parseInt(g.reps[0]) <= 1 ? ' rep' : ' reps');
  return groupes
    .map((g, i) => {
      const n = g.reps.length;
      const identiques = n > 1 && g.reps.every((r) => r === g.reps[0]);
      const t =
        g.charge === 0
          ? identiques ? `${n} × ${g.reps[0]}${temps ? ' s' : ' reps'}` : `${g.reps.join(', ')}${unite(g)}`
          : identiques ? `${n} × ${g.reps[0]} à ${fmt(g.charge)} kg` : `${fmt(g.charge)} kg × ${g.reps.join(', ')}`;
      return `${i === 0 ? '' : g.degressive ? ' puis ' : ' ; '}${t}`;
    })
    .join('');
}

// ——— Mise à jour d'un modèle depuis une séance ———

export type Changement =
  | { type: 'remplacement'; ancien: number; nouveau: number }
  | { type: 'ajout'; exerciceId: number; series: number; apres?: number }
  | { type: 'series'; exerciceId: number; avant: number; apres: number }
  | { type: 'ordre'; ordre: number[] }
  | { type: 'supersets'; supersets: number[][] };

/**
 * Changements à proposer pour un modèle après une séance faite depuis lui.
 * Un exercice sauté ou fait avec MOINS de séries n'est jamais un changement
 * (fatigue, manque de temps) : seuls comptent les remplacements, les ajouts,
 * les séries en plus et l'ordre des exercices du modèle effectivement faits.
 * - `ordreSeance` : exercices de la séance dans l'ordre ;
 * - `nbSeries` : séries de travail faites par exercice ;
 * - `remplacements` : exercice du modèle → exercice qui l'a remplacé.
 */
export function changementsModele(
  items: { exerciceId: number; series: number }[],
  ordreSeance: number[],
  nbSeries: Map<number, number>,
  remplacements: { [ancien: number]: number } = {},
): Changement[] {
  const res: Changement[] = [];
  const dansModele = new Set(items.map((i) => i.exerciceId));
  const fait = (id: number) => (nbSeries.get(id) ?? 0) > 0;
  const remplacants = new Set<number>();
  for (const it of items) {
    const n = remplacements[it.exerciceId];
    if (n !== undefined && fait(n) && !fait(it.exerciceId) && !dansModele.has(n)) {
      res.push({ type: 'remplacement', ancien: it.exerciceId, nouveau: n });
      remplacants.add(n);
    }
  }
  for (const it of items) {
    const n = nbSeries.get(it.exerciceId) ?? 0;
    if (n > it.series) res.push({ type: 'series', exerciceId: it.exerciceId, avant: it.series, apres: n });
  }
  let precedent: number | undefined;
  for (const id of ordreSeance) {
    // Ancré sur l'exercice du modèle : la place reste bonne même si le remplacement est refusé.
    if (dansModele.has(id)) precedent = id;
    else if (remplacants.has(id)) precedent = Number(Object.keys(remplacements).find((k) => remplacements[Number(k)] === id));
    else if (fait(id)) res.push({ type: 'ajout', exerciceId: id, series: nbSeries.get(id)!, apres: precedent });
  }
  // Ordre : les exercices du modèle faits, dans l'ordre de la séance ; les sautés gardent leur place.
  const faitsModele = items.map((i) => i.exerciceId).filter((id) => fait(id) || (remplacements[id] !== undefined && fait(remplacements[id])));
  const position = (id: number) => {
    const r = remplacements[id];
    const k = ordreSeance.indexOf(r !== undefined && fait(r) && !fait(id) ? r : id);
    return k < 0 ? Infinity : k;
  };
  const tries = [...faitsModele].sort((a, b) => position(a) - position(b));
  if (tries.some((id, k) => id !== faitsModele[k])) {
    const ordre = items.map((i) => i.exerciceId);
    let k = 0;
    for (let i = 0; i < ordre.length; i++) if (faitsModele.includes(ordre[i])) ordre[i] = tries[k++];
    res.push({ type: 'ordre', ordre });
  }
  return res;
}

/** Applique les changements retenus à une liste d'items de modèle. */
export function appliquerChangements<T extends { exerciceId: number; series: number; reps?: number; reposSec?: number }>(items: T[], changements: Changement[]): T[] {
  let l: { exerciceId: number; series: number; reps?: number; reposSec?: number }[] = items.map((i) => ({ ...i }));
  const ordre = changements.find((c) => c.type === 'ordre');
  if (ordre && ordre.type === 'ordre') l = ordre.ordre.map((id) => l.find((i) => i.exerciceId === id)!).filter(Boolean);
  for (const c of changements) {
    if (c.type === 'series') l = l.map((i) => (i.exerciceId === c.exerciceId ? { ...i, series: c.apres } : i));
    if (c.type === 'remplacement') l = l.map((i) => (i.exerciceId === c.ancien ? { exerciceId: c.nouveau, series: i.series, ...(i.reps ? { reps: i.reps } : {}) } : i));
  }
  // Ajouts : après leur exercice d'ancrage, dans l'ordre où ils ont été faits.
  const remplacant = new Map(changements.flatMap((c) => (c.type === 'remplacement' ? [[c.ancien, c.nouveau] as const] : [])));
  const poses = new Map<number | undefined, number>();
  for (const c of changements) {
    if (c.type !== 'ajout') continue;
    const ancre = c.apres === undefined ? undefined : (remplacant.get(c.apres) ?? c.apres);
    const k = ancre === undefined ? -1 : l.findIndex((i) => i.exerciceId === ancre);
    const n = poses.get(ancre) ?? 0;
    l.splice(k + 1 + n, 0, { exerciceId: c.exerciceId, series: c.series });
    poses.set(ancre, n + 1);
  }
  return l as T[];
}

// ——— Tendance du poids de corps ———

/**
 * Pente du poids (kg par semaine) sur les `jours` derniers jours, par régression
 * linéaire sur les pesées. Null s'il y a moins de 2 pesées sur 7 jours d'écart.
 */
export function pentePoids(points: PointDate[], aujourdhui: string, jours = 30): number | null {
  const debut = ajouterJours(aujourdhui, -(jours - 1));
  const l = points.filter((p) => p.date >= debut && p.date <= aujourdhui);
  if (l.length < 2) return null;
  const x = l.map((p) => ecartJours(debut, p.date));
  const etendue = Math.max(...x) - Math.min(...x);
  if (etendue < 7) return null;
  const mx = x.reduce((a, b) => a + b, 0) / x.length;
  const my = l.reduce((a, p) => a + p.valeur, 0) / l.length;
  let num = 0;
  let den = 0;
  l.forEach((p, i) => {
    num += (x[i] - mx) * (p.valeur - my);
    den += (x[i] - mx) ** 2;
  });
  return den === 0 ? null : (num / den) * 7;
}

