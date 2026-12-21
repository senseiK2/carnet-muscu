// Actions sur les séances et les séries. Chaque action qui écrit plusieurs
// enregistrements le fait dans une transaction Dexie unique.

import { db, type BaseMuscu } from './db';
import { dateLocale, horodatage, versDate } from './dates';
import { recordsBattus, type RecordBattu } from './calculs';
import type { Cardio, ItemModele, Seance, Serie, SerieProposee } from './types';

/** Brouillon d'une séance : séries prévues et valeurs saisies pas encore validées. */
export interface Brouillon {
  /** Nombre de séries prévues par exercice. */
  nb: Record<number, number>;
  /** Valeurs modifiées par l'utilisateur, par exercice puis par index de série. */
  val: Record<number, Record<number, SerieProposee>>;
}

export const cleBrouillon = (seanceId: number) => `brouillon:${seanceId}`;

export async function lireBrouillon(seanceId: number, base: BaseMuscu = db): Promise<Brouillon> {
  const r = await base.reglages.get(cleBrouillon(seanceId));
  const v = r?.valeur as Brouillon | undefined;
  return { nb: v?.nb ?? {}, val: v?.val ?? {} };
}

export async function ecrireBrouillon(seanceId: number, b: Brouillon, base: BaseMuscu = db): Promise<void> {
  await base.reglages.put({ cle: cleBrouillon(seanceId), valeur: JSON.parse(JSON.stringify(b)) });
}

export async function seanceEnCours(base: BaseMuscu = db): Promise<Seance | undefined> {
  return base.seances.where('statut').equals('en_cours').first();
}

/**
 * Démarre une séance (depuis un modèle ou vide).
 * - Séance du jour : s'il en existe déjà une en cours, on la renvoie (une seule à la fois).
 * - Séance passée (`date` fournie) : créée directement « terminée », datée à midi.
 */
export async function demarrerSeance(
  opts: { modeleId?: number; date?: string } = {},
  base: BaseMuscu = db,
): Promise<number> {
  return base.transaction('rw', base.seances, base.modeles, base.reglages, base.series, async () => {
    const passee = opts.date !== undefined && opts.date !== dateLocale();
    if (!passee) {
      const enCours = await seanceEnCours(base);
      if (enCours) return enCours.id!;
    }
    const modele = opts.modeleId !== undefined ? await base.modeles.get(opts.modeleId) : undefined;
    const date = opts.date ?? dateLocale();
    const debut = passee ? horodatage(date, 12) : Date.now();
    const id = (await base.seances.add({
      date,
      modeleId: modele?.id,
      debut,
      statut: passee ? 'terminee' : 'en_cours',
      exercices: modele ? modele.items.map((i) => i.exerciceId) : [],
    })) as number;
    // Les échauffements de la dernière fois s'AJOUTENT aux séries de travail du
    // modèle (sinon un modèle à 4 séries n'en propose plus que 2 de travail).
    const b: Brouillon = { nb: {}, val: {} };
    for (const it of modele?.items ?? []) {
      const d = await derniereFois(it.exerciceId, debut, id, base);
      b.nb[it.exerciceId] = it.series + d.series.filter((x) => x.echauffement).length;
    }
    await ecrireBrouillon(id, b, base);
    return id;
  });
}

/**
 * Séries de « la dernière fois » pour un exercice : toutes les séries de la
 * dernière séance (antérieure à `avant`, hors séance courante) où il a été fait,
 * quel que soit le modèle, triées par ordre.
 */
export async function derniereFois(
  exerciceId: number,
  avant: number,
  exclureSeanceId?: number,
  base: BaseMuscu = db,
): Promise<{ series: Serie[]; date?: string }> {
  const candidates = await base.series
    .where('[exerciceId+faiteA]')
    .between([exerciceId, -Infinity], [exerciceId, avant], true, false)
    .reverse()
    .toArray();
  const derniere = candidates.find((s) => s.seanceId !== exclureSeanceId);
  if (!derniere) return { series: [] };
  const series = candidates.filter((s) => s.seanceId === derniere.seanceId).sort((a, b) => a.ordre - b.ordre);
  const seance = await base.seances.get(derniere.seanceId);
  return { series, date: seance?.date };
}

/** Historique d'un exercice avant un instant (pour la détection des records). */
async function historiqueAvant(exerciceId: number, avant: number, exclureId: number | undefined, base: BaseMuscu) {
  const l = await base.series
    .where('[exerciceId+faiteA]')
    .between([exerciceId, -Infinity], [exerciceId, avant], true, false)
    .toArray();
  return l.filter((s) => s.id !== exclureId);
}

/**
 * Valide une série en un tap : écrite immédiatement en base.
 * Renvoie la série enregistrée et les records battus (alerte en direct).
 */
export async function validerSerie(
  seanceId: number,
  exerciceId: number,
  valeurs: SerieProposee,
  base: BaseMuscu = db,
): Promise<{ serie: Serie; records: RecordBattu[] }> {
  return base.transaction('rw', base.seances, base.series, async () => {
    const seance = await base.seances.get(seanceId);
    if (!seance) throw new Error('Séance introuvable');
    const deLaSeance = await base.series.where('seanceId').equals(seanceId).toArray();
    const deLExo = deLaSeance.filter((s) => s.exerciceId === exerciceId);
    const ordre = deLExo.reduce((m, s) => Math.max(m, s.ordre), -1) + 1;
    // Séance en direct : heure réelle. Séance passée : heure fictive ordonnée.
    const faiteA =
      seance.statut === 'en_cours'
        ? Math.max(Date.now(), ...deLaSeance.map((s) => s.faiteA + 1))
        : seance.debut + (deLaSeance.length + 1) * 60_000;
    const serie: Serie = {
      seanceId,
      exerciceId,
      ordre,
      charge: valeurs.charge,
      reps: valeurs.reps,
      echauffement: valeurs.echauffement,
      faiteA,
    };
    serie.id = (await base.series.add(serie)) as number;
    if (!seance.exercices.includes(exerciceId)) {
      await base.seances.update(seanceId, { exercices: [...seance.exercices, exerciceId] });
    }
    const hist = await historiqueAvant(exerciceId, faiteA, serie.id, base);
    return { serie, records: recordsBattus(serie, hist) };
  });
}

export async function modifierSerie(id: number, modif: Partial<Pick<Serie, 'charge' | 'reps' | 'echauffement'>>, base: BaseMuscu = db) {
  await base.series.update(id, modif);
}

export async function supprimerSerie(id: number, base: BaseMuscu = db): Promise<Serie | undefined> {
  return base.transaction('rw', base.series, async () => {
    const s = await base.series.get(id);
    if (s) await base.series.delete(id);
    return s;
  });
}

export async function restaurerSerie(s: Serie, base: BaseMuscu = db) {
  await base.series.put(s);
}

export async function ajouterExercice(seanceId: number, exerciceId: number, base: BaseMuscu = db) {
  await base.transaction('rw', base.seances, async () => {
    const s = await base.seances.get(seanceId);
    if (s && !s.exercices.includes(exerciceId)) await base.seances.update(seanceId, { exercices: [...s.exercices, exerciceId] });
  });
}

export interface AnnulationRetrait {
  seanceId: number;
  exercices: number[];
  series: Serie[];
}

/** Retire un exercice de la séance (et ses séries). Renvoie de quoi annuler. */
export async function retirerExercice(seanceId: number, exerciceId: number, base: BaseMuscu = db): Promise<AnnulationRetrait> {
  return base.transaction('rw', base.seances, base.series, async () => {
    const s = await base.seances.get(seanceId);
    if (!s) throw new Error('Séance introuvable');
    const series = await base.series.where('seanceId').equals(seanceId).filter((x) => x.exerciceId === exerciceId).toArray();
    await base.series.bulkDelete(series.map((x) => x.id!));
    await base.seances.update(seanceId, { exercices: s.exercices.filter((e) => e !== exerciceId) });
    return { seanceId, exercices: s.exercices, series };
  });
}

export async function annulerRetrait(a: AnnulationRetrait, base: BaseMuscu = db) {
  await base.transaction('rw', base.seances, base.series, async () => {
    await base.seances.update(a.seanceId, { exercices: a.exercices });
    await base.series.bulkPut(a.series);
  });
}

/** Déplace un exercice d'un cran vers le haut (-1) ou le bas (+1). */
export async function deplacerExercice(seanceId: number, exerciceId: number, sens: -1 | 1, base: BaseMuscu = db) {
  await base.transaction('rw', base.seances, async () => {
    const s = await base.seances.get(seanceId);
    if (!s) return;
    const l = [...s.exercices];
    const i = l.indexOf(exerciceId);
    const j = i + sens;
    if (i < 0 || j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]];
    await base.seances.update(seanceId, { exercices: l });
  });
}

/** Remplace l'ordre des exercices (glisser-déposer) ; renvoie l'ancien ordre. */
export async function ordonnerExercices(seanceId: number, ordre: number[], base: BaseMuscu = db): Promise<number[] | undefined> {
  return base.transaction('rw', base.seances, async () => {
    const s = await base.seances.get(seanceId);
    if (!s) return undefined;
    // Sécurité : on ne garde que des exercices de la séance, sans en perdre.
    const l = ordre.filter((e) => s.exercices.includes(e));
    for (const e of s.exercices) if (!l.includes(e)) l.push(e);
    await base.seances.update(seanceId, { exercices: l });
    return s.exercices;
  });
}

/**
 * Termine la séance. Les exercices sans aucune série sont retirés de la liste.
 * Une séance totalement vide (ni série ni cardio) est supprimée : renvoie false.
 */
export async function terminerSeance(seanceId: number, base: BaseMuscu = db): Promise<boolean> {
  return base.transaction('rw', base.seances, base.series, base.cardio, base.reglages, async () => {
    const s = await base.seances.get(seanceId);
    if (!s) return false;
    const series = await base.series.where('seanceId').equals(seanceId).toArray();
    const nbCardio = await base.cardio.where('seanceId').equals(seanceId).count();
    await base.reglages.delete(cleBrouillon(seanceId));
    if (series.length === 0 && nbCardio === 0) {
      await base.seances.delete(seanceId);
      return false;
    }
    const faits = new Set(series.map((x) => x.exerciceId));
    const derniere = series.reduce((m, x) => Math.max(m, x.faiteA), s.debut);
    await base.seances.update(seanceId, {
      statut: 'terminee',
      fin: s.statut === 'en_cours' ? Date.now() : (s.fin ?? derniere),
      exercices: s.exercices.filter((e) => faits.has(e)),
    });
    return true;
  });
}

export interface InstantaneSeance {
  seance: Seance;
  series: Serie[];
  cardio: Cardio[];
  brouillon?: unknown;
}

/** Supprime une séance avec ses séries et son cardio ; renvoie de quoi annuler. */
export async function supprimerSeance(seanceId: number, base: BaseMuscu = db): Promise<InstantaneSeance | undefined> {
  return base.transaction('rw', base.seances, base.series, base.cardio, base.reglages, async () => {
    const seance = await base.seances.get(seanceId);
    if (!seance) return undefined;
    const series = await base.series.where('seanceId').equals(seanceId).toArray();
    const cardio = await base.cardio.where('seanceId').equals(seanceId).toArray();
    const brouillon = (await base.reglages.get(cleBrouillon(seanceId)))?.valeur;
    await base.series.bulkDelete(series.map((s) => s.id!));
    await base.cardio.bulkDelete(cardio.map((c) => c.id!));
    await base.reglages.delete(cleBrouillon(seanceId));
    await base.seances.delete(seanceId);
    return { seance, series, cardio, brouillon };
  });
}

export async function restaurerSeance(i: InstantaneSeance, base: BaseMuscu = db) {
  await base.transaction('rw', base.seances, base.series, base.cardio, base.reglages, async () => {
    await base.seances.put(i.seance);
    await base.series.bulkPut(i.series);
    await base.cardio.bulkPut(i.cardio);
    if (i.brouillon !== undefined) await base.reglages.put({ cle: cleBrouillon(i.seance.id!), valeur: i.brouillon });
  });
}

/**
 * Change la date d'une séance. Les horodatages (début, fin, séries) sont décalés
 * d'autant pour garder un historique cohérent (pré-remplissage, records).
 */
export async function changerDateSeance(seanceId: number, date: string, base: BaseMuscu = db) {
  await base.transaction('rw', base.seances, base.series, base.cardio, async () => {
    const s = await base.seances.get(seanceId);
    if (!s || s.date === date) return;
    const delta = versDate(date).getTime() - versDate(s.date).getTime();
    await base.seances.update(seanceId, { date, debut: s.debut + delta, fin: s.fin === undefined ? undefined : s.fin + delta });
    const series = await base.series.where('seanceId').equals(seanceId).toArray();
    await base.series.bulkPut(series.map((x) => ({ ...x, faiteA: x.faiteA + delta })));
    await base.cardio.where('seanceId').equals(seanceId).modify({ date });
  });
}

export interface AnnulationRemplacement {
  seanceId: number;
  exercices: number[];
  brouillon: unknown;
}

/**
 * Remplace un exercice par un autre (machine prise…). Si l'ancien a déjà des
 * séries validées, il reste et le nouveau est inséré juste après ; sinon il est
 * remplacé à sa place, avec le même nombre de séries prévues.
 */
export async function remplacerExercice(
  seanceId: number,
  ancienId: number,
  nouveauId: number,
  base: BaseMuscu = db,
): Promise<AnnulationRemplacement> {
  return base.transaction('rw', base.seances, base.series, base.reglages, async () => {
    const s = await base.seances.get(seanceId);
    if (!s) throw new Error('Séance introuvable');
    const brouillonAvant = (await base.reglages.get(cleBrouillon(seanceId)))?.valeur;
    const b = await lireBrouillon(seanceId, base);
    const nbFaites = await base.series.where('seanceId').equals(seanceId).filter((x) => x.exerciceId === ancienId).count();
    const l = s.exercices.filter((e) => e !== nouveauId);
    const i = l.indexOf(ancienId);
    if (nbFaites > 0) l.splice(i + 1, 0, nouveauId);
    else l.splice(i, 1, nouveauId);
    if (b.nb[ancienId] !== undefined) {
      const restantes = Math.max(1, b.nb[ancienId] - nbFaites);
      b.nb[nouveauId] = restantes;
      if (nbFaites > 0) b.nb[ancienId] = nbFaites;
      else delete b.nb[ancienId];
    }
    delete b.val[ancienId];
    delete b.val[nouveauId];
    await base.seances.update(seanceId, { exercices: l });
    await ecrireBrouillon(seanceId, b, base);
    return { seanceId, exercices: s.exercices, brouillon: brouillonAvant };
  });
}

export async function annulerRemplacement(a: AnnulationRemplacement, base: BaseMuscu = db) {
  await base.transaction('rw', base.seances, base.reglages, async () => {
    await base.seances.update(a.seanceId, { exercices: a.exercices });
    if (a.brouillon !== undefined) await base.reglages.put({ cle: cleBrouillon(a.seanceId), valeur: a.brouillon });
  });
}

/**
 * Items de modèle correspondant à ce qui a été fait pendant une séance : les
 * exercices dans l'ordre de la séance, avec leur nombre de séries de travail.
 * Le repos réglé dans le modèle est conservé. Null si rien ne change.
 */
export async function modeleDepuisSeance(seanceId: number, base: BaseMuscu = db): Promise<ItemModele[] | null> {
  const s = await base.seances.get(seanceId);
  if (!s || s.modeleId === undefined) return null;
  const m = await base.modeles.get(s.modeleId);
  if (!m) return null;
  const series = await base.series.where('seanceId').equals(seanceId).toArray();
  const anciens = new Map(m.items.map((i) => [i.exerciceId, i]));
  const items: ItemModele[] = [];
  for (const exId of s.exercices) {
    const nb = series.filter((x) => x.exerciceId === exId && !x.echauffement).length;
    if (nb === 0) continue;
    const ancien = anciens.get(exId);
    items.push(ancien?.reposSec !== undefined ? { exerciceId: exId, series: nb, reposSec: ancien.reposSec } : { exerciceId: exId, series: nb });
  }
  if (items.length === 0) return null;
  const identique =
    items.length === m.items.length && items.every((it, i) => it.exerciceId === m.items[i].exerciceId && it.series === m.items[i].series);
  return identique ? null : items;
}

/** Met à jour le modèle de la séance ; renvoie les anciens items (pour « Annuler »). */
export async function mettreAJourModele(seanceId: number, base: BaseMuscu = db): Promise<{ modeleId: number; items: ItemModele[] } | null> {
  return base.transaction('rw', base.seances, base.series, base.modeles, async () => {
    const items = await modeleDepuisSeance(seanceId, base);
    const s = await base.seances.get(seanceId);
    if (!items || s?.modeleId === undefined) return null;
    const m = await base.modeles.get(s.modeleId);
    if (!m) return null;
    await base.modeles.update(m.id!, { items });
    return { modeleId: m.id!, items: m.items };
  });
}

/** Rouvre une séance terminée pour la corriger (sans changer son statut). */
export async function seanceParId(id: number, base: BaseMuscu = db) {
  return base.seances.get(id);
}
