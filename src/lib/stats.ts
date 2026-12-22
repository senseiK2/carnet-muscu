// Statistiques calculées à partir des séries en base (jamais stockées).

import { db, estIsolation, type BaseMuscu } from './db';
import {
  courbesExercice,
  records,
  recordsDeSeance,
  seriesParMuscleParSemaine,
  seriesTravail,
  niveau,
  seriesPleines,
  tendance,
  volume,
  type Granularite,
  type Tendance,
} from './calculs';
import { ajouterJours, dateLocale, debutSemaine } from './dates';
import type { Exercice, Muscle, Serie } from './types';

export async function carteExercices(base: BaseMuscu = db): Promise<Map<number, Exercice>> {
  const l = await base.exercices.toArray();
  return new Map(l.map((e) => [e.id!, e]));
}

export async function datesDesSeances(base: BaseMuscu = db): Promise<Map<number, string>> {
  const l = await base.seances.toArray();
  return new Map(l.map((s) => [s.id!, s.date]));
}

/**
 * Séries d'un groupe de séances, lues d'un bloc (plage d'identifiants) puis triées :
 * bien plus rapide que `anyOf` ou `filter`, qui avancent ligne à ligne.
 */
async function seriesDesSeances(ids: Set<number>, base: BaseMuscu): Promise<Serie[]> {
  if (ids.size === 0) return [];
  const l = await base.series.where('seanceId').between(Math.min(...ids), Math.max(...ids), true, true).toArray();
  return l.filter((s) => ids.has(s.seanceId));
}

export interface EcartExercice {
  exerciceId: number;
  avant?: { charge: number; reps: number };
  maintenant?: { charge: number; reps: number };
  /** Totaux des séries de travail (reps, volume, nombre de séries). */
  totalAvant?: { reps: number; volume: number; series: number };
  totalMaintenant?: { reps: number; volume: number; series: number };
}

export interface ResumeSeance {
  volume: number;
  nbSeries: number;
  nbEchauffements: number;
  nbDegressives: number;
  records: Awaited<ReturnType<typeof recordsDeSeance>>;
  precedente?: { id: number; date: string; volume: number; nbSeries: number };
  ecarts: EcartExercice[];
}

/** Meilleure série d'une liste, charge et reps ensemble : 80 × 10 vaut mieux que 82,5 × 3. */
function meilleureSerie(series: Serie[]) {
  let best: Serie | undefined;
  for (const s of seriesPleines(series)) if (!best || niveau(s) > niveau(best)) best = s;
  return best ? { charge: best.charge, reps: best.reps } : undefined;
}

function totaux(series: Serie[], exercices: Map<number, Exercice>) {
  const t = seriesTravail(series);
  return t.length ? { reps: t.reduce((a, s) => a + s.reps, 0), volume: volume(t, exercices), series: seriesPleines(t).length } : undefined;
}

/** Résumé de fin de séance : durée, volume, records, écart avec la dernière du même modèle. */
export async function resumeSeance(seanceId: number, base: BaseMuscu = db): Promise<ResumeSeance | undefined> {
  const seance = await base.seances.get(seanceId);
  if (!seance) return undefined;
  const series = await base.series.where('seanceId').equals(seanceId).toArray();
  const exoIds = [...new Set(series.map((s) => s.exerciceId))];
  const debutSeance = series.reduce((m, s) => Math.min(m, s.faiteA), Infinity);
  const historique: Serie[] = [];
  for (const id of exoIds) {
    historique.push(
      ...(await base.series
        .where('[exerciceId+faiteA]')
        .between([id, -Infinity], [id, debutSeance], true, false)
        .toArray()).filter((s) => s.seanceId !== seanceId),
    );
  }
  const exercices = await carteExercices(base);
  let precedente: ResumeSeance['precedente'];
  const ecarts: EcartExercice[] = [];
  if (seance.modeleId !== undefined) {
    const memes = (await base.seances.where('statut').equals('terminee').toArray())
      .filter((s) => s.modeleId === seance.modeleId && s.id !== seanceId && s.debut < seance.debut)
      .sort((a, b) => b.debut - a.debut);
    const p = memes[0];
    if (p) {
      const sp = await base.series.where('seanceId').equals(p.id!).toArray();
      precedente = { id: p.id!, date: p.date, volume: volume(sp, exercices), nbSeries: seriesPleines(sp).length };
      const tous = [...new Set([...seance.exercices, ...exoIds, ...p.exercices])];
      for (const id of tous) {
        const sa = sp.filter((s) => s.exerciceId === id);
        const sm = series.filter((s) => s.exerciceId === id);
        const avant = meilleureSerie(sa);
        const maintenant = meilleureSerie(sm);
        if (avant || maintenant) ecarts.push({ exerciceId: id, avant, maintenant, totalAvant: totaux(sa, exercices), totalMaintenant: totaux(sm, exercices) });
      }
    }
  }
  return {
    volume: volume(series, exercices),
    nbSeries: seriesPleines(series).length,
    nbEchauffements: series.filter((s) => s.echauffement).length,
    nbDegressives: series.filter((s) => s.degressive).length,
    records: recordsDeSeance(series, historique),
    precedente,
    ecarts,
  };
}

/** Courbes et records d'un exercice. */
export async function progressionExercice(exerciceId: number, g: Granularite, base: BaseMuscu = db) {
  const series = await base.series.where('exerciceId').equals(exerciceId).toArray();
  const dates = await datesDesSeances(base);
  return { courbes: courbesExercice(series, dates, g), records: records(series), nb: seriesPleines(series).length, dates };
}

/** Séries par muscle pour les `n` dernières semaines (la courante incluse). */
export async function seriesParMuscleSemaines(n = 8, base: BaseMuscu = db) {
  const lundi = debutSemaine(dateLocale());
  const semaines = Array.from({ length: n }, (_, i) => ajouterJours(lundi, -7 * i));
  const debut = semaines[semaines.length - 1];
  const seances = await base.seances.where('date').aboveOrEqual(debut).toArray();
  const dates = new Map(seances.map((s) => [s.id!, s.date]));
  const series = await seriesDesSeances(new Set(dates.keys()), base);
  const exos = await carteExercices(base);
  const parSemaine = seriesParMuscleParSemaine(series, exos, dates);
  return semaines.map((s) => ({ semaine: s, muscles: parSemaine.get(s) ?? new Map<Muscle, number>() }));
}

/**
 * Pas de max estimé pour l'élastique (la « charge » n'y a pas de sens), au poids du
 * corps (la charge saisie est un lest) ni en isolation (personne ne fait un max aux élévations).
 */
export const sansMaxEstime = (e?: Exercice) => e?.materiel === 'Élastique' || e?.materiel === 'Poids du corps' || estIsolation(e);

/** Exercices épinglés sur l'accueil (réglage « epingles »). */
export async function lireEpingles(base: BaseMuscu = db): Promise<number[]> {
  return ((await base.reglages.get('epingles'))?.valeur as number[] | undefined) ?? [];
}

export async function basculerEpingle(exerciceId: number, base: BaseMuscu = db): Promise<boolean> {
  const l = await lireEpingles(base);
  const epingle = !l.includes(exerciceId);
  await base.reglages.put({ cle: 'epingles', valeur: epingle ? [...l, exerciceId] : l.filter((x) => x !== exerciceId) });
  return epingle;
}

/**
 * Exercices clés : les plus pratiqués sur 90 jours, avec leur tendance
 * (max estimé actuel, écart sur 4 et 12 semaines, mini-courbe).
 */
export async function exercicesCles(n = 4, base: BaseMuscu = db) {
  // Exercices épinglés d'abord ; sinon les plus pratiqués sur 90 jours.
  const epingles = await lireEpingles(base);
  let top = epingles;
  if (top.length === 0) {
    const recentes = await base.seances.where('date').aboveOrEqual(ajouterJours(dateLocale(), -90)).primaryKeys();
    const series = seriesPleines(await seriesDesSeances(new Set(recentes as number[]), base));
    const compte = new Map<number, number>();
    for (const s of series) compte.set(s.exerciceId, (compte.get(s.exerciceId) ?? 0) + 1);
    top = [...compte.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([id]) => id);
  }
  const exos = await carteExercices(base);
  const dates = await datesDesSeances(base);
  const res: { exercice: Exercice; tendance: Tendance }[] = [];
  for (const id of top) {
    const e = exos.get(id);
    if (!e) continue;
    const t = tendance(await base.series.where('exerciceId').equals(id).toArray(), dates, { materiel: e.materiel, isolation: estIsolation(e) });
    if (t) res.push({ exercice: e, tendance: t });
  }
  return res;
}
