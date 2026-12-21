// Logique de calcul pure (sans base de données), entièrement testée.
// Règle d'or : les séries d'échauffement sont exclues de TOUS les calculs.

import type { Exercice, Muscle, Serie, SerieProposee } from './types';
import { ajouterJours, debutAnnee, debutMois, debutSemaine } from './dates';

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
  if (type === 'unrm') return '1RM estimé';
  if (type === 'reps') return 'Reps max au poids du corps';
  return `Meilleure charge à ${type.slice(2)} reps`;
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
 * Courbes d'un exercice : charge max et meilleur 1RM estimé par période.
 * `dateDeSeance` donne la date locale de chaque séance.
 */
export function courbesExercice(series: Serie[], dateDeSeance: Map<number, string>, g: Granularite) {
  const charges: PointDate[] = [];
  const unrms: PointDate[] = [];
  for (const s of seriesTravail(series)) {
    const date = dateDeSeance.get(s.seanceId);
    if (!date || s.reps <= 0) continue;
    charges.push({ date, valeur: s.charge });
    const e = unRM(s.charge, s.reps);
    if (e !== null) unrms.push({ date, valeur: e });
  }
  return { chargeMax: maxParPeriode(charges, g), unRM: maxParPeriode(unrms, g) };
}
