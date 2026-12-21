// Statistiques calculées à partir des séries en base (jamais stockées).

import { db, type BaseMuscu } from './db';
import {
  courbesExercice,
  records,
  recordsDeSeance,
  seriesParMuscleParSemaine,
  seriesTravail,
  tendance,
  unRM,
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

export interface EcartExercice {
  exerciceId: number;
  avant?: { charge: number; reps: number };
  maintenant?: { charge: number; reps: number };
}

export interface ResumeSeance {
  dureeMs?: number;
  volume: number;
  nbSeries: number;
  nbEchauffements: number;
  records: Awaited<ReturnType<typeof recordsDeSeance>>;
  precedente?: { id: number; date: string; volume: number; nbSeries: number };
  ecarts: EcartExercice[];
}

/** Meilleure série (max estimé, puis charge) d'une liste. */
function meilleureSerie(series: Serie[]) {
  let best: Serie | undefined;
  let score = -1;
  for (const s of seriesTravail(series)) {
    const v = unRM(s.charge, s.reps) ?? s.charge + s.reps / 1000;
    if (v > score) {
      score = v;
      best = s;
    }
  }
  return best ? { charge: best.charge, reps: best.reps } : undefined;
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
        .filter((s) => s.seanceId !== seanceId)
        .toArray()),
    );
  }
  let precedente: ResumeSeance['precedente'];
  const ecarts: EcartExercice[] = [];
  if (seance.modeleId !== undefined) {
    const memes = (await base.seances.where('statut').equals('terminee').toArray())
      .filter((s) => s.modeleId === seance.modeleId && s.id !== seanceId && s.debut < seance.debut)
      .sort((a, b) => b.debut - a.debut);
    const p = memes[0];
    if (p) {
      const sp = await base.series.where('seanceId').equals(p.id!).toArray();
      precedente = { id: p.id!, date: p.date, volume: volume(sp), nbSeries: seriesTravail(sp).length };
      const tous = [...new Set([...seance.exercices, ...exoIds, ...p.exercices])];
      for (const id of tous) {
        const avant = meilleureSerie(sp.filter((s) => s.exerciceId === id));
        const maintenant = meilleureSerie(series.filter((s) => s.exerciceId === id));
        if (avant || maintenant) ecarts.push({ exerciceId: id, avant, maintenant });
      }
    }
  }
  return {
    dureeMs: seance.fin !== undefined ? seance.fin - seance.debut : undefined,
    volume: volume(series),
    nbSeries: seriesTravail(series).length,
    nbEchauffements: series.length - seriesTravail(series).length,
    records: recordsDeSeance(series, historique),
    precedente,
    ecarts,
  };
}

/** Courbes et records d'un exercice. */
export async function progressionExercice(exerciceId: number, g: Granularite, base: BaseMuscu = db) {
  const series = await base.series.where('exerciceId').equals(exerciceId).toArray();
  const dates = await datesDesSeances(base);
  return { courbes: courbesExercice(series, dates, g), records: records(series), nb: seriesTravail(series).length, dates };
}

/** Séries par muscle pour les `n` dernières semaines (la courante incluse). */
export async function seriesParMuscleSemaines(n = 8, base: BaseMuscu = db) {
  const lundi = debutSemaine(dateLocale());
  const semaines = Array.from({ length: n }, (_, i) => ajouterJours(lundi, -7 * i));
  const debut = semaines[semaines.length - 1];
  const seances = await base.seances.where('date').aboveOrEqual(debut).toArray();
  const dates = new Map(seances.map((s) => [s.id!, s.date]));
  const series = await base.series.where('seanceId').anyOf([...dates.keys()]).toArray();
  const exos = await carteExercices(base);
  const parSemaine = seriesParMuscleParSemaine(series, exos, dates);
  return semaines.map((s) => ({ semaine: s, muscles: parSemaine.get(s) ?? new Map<Muscle, number>() }));
}

/** Pas de max estimé pour les élastiques (la « charge » n'y a pas de sens) : on suit les reps. */
export const sansMaxEstime = (e?: Pick<Exercice, 'materiel'>) => e?.materiel === 'Élastique';

/**
 * Exercices clés : les plus pratiqués sur 90 jours, avec leur tendance
 * (max estimé actuel, écart sur 4 et 12 semaines, mini-courbe).
 */
export async function exercicesCles(n = 4, base: BaseMuscu = db) {
  const depuis = Date.now() - 90 * 86_400_000;
  const series = seriesTravail(await base.series.filter((s) => s.faiteA >= depuis).toArray());
  const compte = new Map<number, number>();
  for (const s of series) compte.set(s.exerciceId, (compte.get(s.exerciceId) ?? 0) + 1);
  const top = [...compte.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([id]) => id);
  const exos = await carteExercices(base);
  const dates = await datesDesSeances(base);
  const res: { exercice: Exercice; tendance: Tendance }[] = [];
  for (const id of top) {
    const e = exos.get(id);
    if (!e) continue;
    const t = tendance(await base.series.where('exerciceId').equals(id).toArray(), dates, { reps: sansMaxEstime(e) });
    if (t) res.push({ exercice: e, tendance: t });
  }
  return res;
}
