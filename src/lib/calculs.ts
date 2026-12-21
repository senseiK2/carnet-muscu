// Logique de calcul pure (sans base de données), entièrement testée.
// Règle d'or : les séries d'échauffement sont exclues de TOUS les calculs.

import type { Exercice, Muscle, Serie, SerieProposee } from './types';
import { ajouterJours, debutAnnee, debutMois, debutSemaine, ecartJours } from './dates';

/** Séries de travail uniquement (échauffements exclus). */
export function seriesTravail<T extends Pick<Serie, 'echauffement'>>(series: T[]): T[] {
  return series.filter((s) => !s.echauffement);
}

/**
 * 1RM estimé (formule d'Epley), uniquement pour 1 à 10 répétitions.
 * Renvoie null hors de cette plage (estimation peu fiable) ou si charge nulle.
 */
export function unRM(charge: number, reps: number): number | null {
  if (reps < 1 || reps > 10 || charge <= 0) return null;
  return reps === 1 ? charge : charge * (1 + reps / 30);
}

/** Volume = Σ charge × reps des séries de travail. */
export function volume(series: Pick<Serie, 'charge' | 'reps' | 'echauffement'>[]): number {
  return seriesTravail(series).reduce((t, s) => t + s.charge * s.reps, 0);
}

export const REPS_RECORDS = [1, 3, 5, 8, 10] as const;

export type TypeRecord = 'charge' | 'unrm' | 'reps' | `rm${(typeof REPS_RECORDS)[number]}`;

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
  const n = Number(type.slice(2));
  return `Meilleure charge à ${n} rep${n > 1 ? 's' : ''}`;
}

/**
 * Records d'un ensemble de séries (en général : toutes les séries d'un exercice).
 * - Charge max ;
 * - meilleur 1RM estimé ;
 * - meilleure charge à 1, 3, 5, 8 et 10 reps (série d'au moins N reps) ;
 * - reps max quand la charge vaut 0 (exercice au poids du corps).
 * À égalité, la série la plus ancienne garde le record.
 */
export function records(series: Serie[]): Map<TypeRecord, Record> {
  const res = new Map<TypeRecord, Record>();
  const garder = (type: TypeRecord, valeur: number, serie: Serie) => {
    const actuel = res.get(type);
    if (!actuel || valeur > actuel.valeur || (valeur === actuel.valeur && serie.faiteA < actuel.serie.faiteA)) {
      res.set(type, { type, libelle: libelleRecord(type), valeur, serie });
    }
  };
  for (const s of seriesTravail(series)) {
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
 */
export function recordsBattus(nouvelle: Serie, historique: Serie[]): RecordBattu[] {
  if (nouvelle.echauffement) return [];
  const avant = records(historique);
  const apres = records([nouvelle]);
  const res: RecordBattu[] = [];
  // Pour les records « charge à N reps », seul le N le plus proche (≤ reps) est
  // signalé : 82,5×8 bat le record à 8 reps, inutile d'annoncer aussi 1, 3 et 5.
  const nPertinent = Math.max(0, ...REPS_RECORDS.filter((n) => n <= nouvelle.reps));
  for (const [type, r] of apres) {
    if (type.startsWith('rm') && Number(type.slice(2)) !== nPertinent) continue;
    const ancien = avant.get(type);
    if (ancien && r.valeur > ancien.valeur + 1e-9) {
      res.push({ type, libelle: r.libelle, valeur: r.valeur, ancien: ancien.valeur });
    }
  }
  // Ordre d'importance : 1RM, charge max, puis le RM à plus de reps.
  const rang = (t: TypeRecord) =>
    t === 'unrm' ? 0 : t === 'charge' ? 1 : t === 'reps' ? 2 : 100 - Number(t.slice(2));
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
    for (const r of recordsBattus(s, hist)) {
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
  series: Pick<Serie, 'exerciceId' | 'echauffement'>[],
  exercices: Map<number, Pick<Exercice, 'musclesPrincipaux' | 'musclesSecondaires'>>,
): Map<Muscle, number> {
  const res = new Map<Muscle, number>();
  for (const s of seriesTravail(series)) {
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
  series: Pick<Serie, 'exerciceId' | 'echauffement' | 'seanceId'>[],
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

export const CIBLE_MIN = 10;
export const CIBLE_MAX = 20;

/** Valeurs proposées par défaut pour un exercice jamais fait. */
export function valeursParDefaut(materiel?: string): SerieProposee {
  if (materiel === 'Poids du corps') return { charge: 0, reps: 10, echauffement: false };
  if (materiel === 'Barre') return { charge: 20, reps: 10, echauffement: false };
  return { charge: 10, reps: 10, echauffement: false };
}

/**
 * Pré-remplissage : la série n reprend la série n de la dernière fois ; s'il y a
 * plus de séries aujourd'hui, on reprend la dernière série de la dernière fois.
 * `derniereFois` = séries de la dernière séance où l'exercice a été fait, dans l'ordre.
 */
export function preRemplir(derniereFois: Pick<Serie, 'charge' | 'reps' | 'echauffement' | 'ordre'>[], index: number, materiel?: string): SerieProposee {
  if (derniereFois.length === 0) return valeursParDefaut(materiel);
  const tri = [...derniereFois].sort((a, b) => a.ordre - b.ordre);
  const s = tri[Math.min(index, tri.length - 1)];
  // Au-delà des séries de la dernière fois, la série reprise est toujours une série de travail.
  const echauffement = index < tri.length ? s.echauffement : false;
  return { charge: s.charge, reps: s.reps, echauffement };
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
  const jours = [...new Set(tri.map((p) => p.date))];
  return jours.map((jour) => {
    const debut = ajouterJours(jour, -6);
    const fenetre = tri.filter((p) => p.date >= debut && p.date <= jour);
    const moy = fenetre.reduce((t, p) => t + p.valeur, 0) / fenetre.length;
    return { date: jour, valeur: moy };
  });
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
  for (const s of seriesTravail(series)) {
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
    if (avant) (r as RecordAffiche).precedent = avant.valeur;
  }
  return res;
}

// ——— Tendance d'un exercice ———

export type MesureTendance = 'unrm' | 'charge' | 'reps';

export interface Tendance {
  /** Ce qui est mesuré : max estimé, charge max (séries > 10 reps) ou reps (poids du corps). */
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
  /** Date (AAAA-MM-JJ) de la dernière séance de l'exercice. */
  derniere: string;
}

/**
 * Tendance d'un exercice, façon « Tendances » d'Apple Forme : on compare la
 * meilleure performance des 4 dernières semaines à celle des 4 semaines
 * d'avant (et de 12 semaines avant). Une variation de moins de 1 % est « stable ».
 */
export function tendance(series: Serie[], dateDeSeance: Map<number, string>, opts: { reps?: boolean } = {}): Tendance | null {
  const travail = seriesTravail(series).filter((s) => s.reps > 0 && dateDeSeance.has(s.seanceId));
  if (travail.length === 0) return null;
  const avecCharge = travail.filter((s) => s.charge > 0);
  const avecUnRM = avecCharge.filter((s) => unRM(s.charge, s.reps) !== null);
  const mesure: MesureTendance = opts.reps ? 'reps' : avecUnRM.length ? 'unrm' : avecCharge.length ? 'charge' : 'reps';
  const points: PointDate[] = [];
  for (const s of travail) {
    const date = dateDeSeance.get(s.seanceId)!;
    const v = mesure === 'unrm' ? unRM(s.charge, s.reps) : mesure === 'charge' ? (s.charge > 0 ? s.charge : null) : s.charge === 0 || opts.reps ? s.reps : null;
    if (v !== null) points.push({ date, valeur: v });
  }
  if (points.length === 0) return null;
  const derniere = points.reduce((m, p) => (p.date > m ? p.date : m), points[0].date);
  const meilleur = (finIncluse: string): number | undefined => {
    const debut = ajouterJours(finIncluse, -27);
    let m: number | undefined;
    for (const p of points) if (p.date >= debut && p.date <= finIncluse) m = Math.max(m ?? -Infinity, p.valeur);
    return m;
  };
  const actuel = meilleur(derniere)!;
  const a4 = meilleur(ajouterJours(derniere, -28));
  const a12 = meilleur(ajouterJours(derniere, -84));
  const ecart4 = a4 === undefined ? undefined : actuel - a4;
  const ecart12 = a12 === undefined ? undefined : actuel - a12;
  const ref = ecart4 ?? ecart12;
  const seuil = mesure === 'reps' ? 0.5 : Math.max(0.01 * actuel, 0.25);
  const sens = ref === undefined || Math.abs(ref) < seuil ? 'stable' : ref > 0 ? 'hausse' : 'baisse';
  const lundi = debutSemaine(derniere);
  const hebdo: (number | null)[] = [];
  for (let i = 11; i >= 0; i--) {
    const debut = ajouterJours(lundi, -7 * i);
    const fin = ajouterJours(debut, 6);
    let m: number | null = null;
    for (const p of points) if (p.date >= debut && p.date <= fin) m = Math.max(m ?? -Infinity, p.valeur);
    hebdo.push(m);
  }
  return { mesure, actuel, ecart4, ecart12, sens, points: hebdo, derniere };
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

