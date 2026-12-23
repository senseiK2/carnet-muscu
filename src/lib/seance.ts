// Actions sur les séances et les séries. Chaque action qui écrit plusieurs
// enregistrements le fait dans une transaction Dexie unique.

import { db, type BaseMuscu } from './db';
import { dateLocale, horodatage, versDate } from './dates';
import { appliquerChangements, changementsModele, recordsBattus, type Changement, type RecordBattu } from './calculs';
import type { Passage } from './coach';
import { lier, normaliser, regrouper, remplacerDans, sortir, supersetsModifies } from './superset';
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
      // Saisie après coup : le début (midi) ne suffit pas à la reconnaître lors d'une fusion.
      ...(passee ? { uid: `p${Date.now()}`, saisieLe: Date.now() } : {}),
      exercices: modele ? regrouper(modele.items.map((i) => i.exerciceId), modele.supersets) : [],
      ...(modele?.supersets?.length ? { supersets: modele.supersets } : {}),
    })) as number;
    // Les échauffements de la dernière fois s'AJOUTENT aux séries de travail du
    // modèle (sinon un modèle à 4 séries n'en propose plus que 2 de travail).
    const b: Brouillon = { nb: {}, val: {} };
    for (const it of modele?.items ?? []) {
      const d = await derniereFois(it.exerciceId, debut, id, base, modele?.id);
      b.nb[it.exerciceId] = it.series + d.series.filter((x) => x.echauffement).length;
    }
    await ecrireBrouillon(id, b, base);
    return id;
  });
}

/**
 * Séries de « la dernière fois » pour un exercice : toutes les séries de la
 * dernière séance (antérieure à `avant`, hors séance courante) où il a été fait,
 * triées par ordre. Avec `modeleId`, la dernière séance de ce modèle passe d'abord
 * (jour lourd et jour léger ne se mélangent pas) ; à défaut, la plus récente.
 */
export async function derniereFois(
  exerciceId: number,
  avant: number,
  exclureSeanceId?: number,
  base: BaseMuscu = db,
  modeleId?: number,
): Promise<{ series: Serie[]; date?: string }> {
  // D'abord les 6 derniers mois ; tout l'historique seulement s'ils ne suffisent pas.
  // (toArray() puis reverse() : le reverse() de Dexie lit ligne à ligne sur Safari.)
  let candidates: Serie[] = [];
  let choisie: number | undefined;
  for (const depuis of [avant - 183 * 86_400_000, -Infinity]) {
    candidates = (await base.series.where('[exerciceId+faiteA]').between([exerciceId, depuis], [exerciceId, avant], true, false).toArray()).reverse();
    const ids = [...new Set(candidates.map((s) => s.seanceId))].filter((x) => x !== exclureSeanceId);
    const duModele = modeleId === undefined ? ids[0] : (await base.seances.bulkGet(ids)).find((s) => s?.modeleId === modeleId)?.id;
    choisie = duModele ?? ids[0];
    if (duModele !== undefined) break;
  }
  const derniere = candidates.find((s) => s.seanceId === choisie);
  if (!derniere) return { series: [] };
  const series = candidates.filter((s) => s.seanceId === derniere.seanceId).sort((a, b) => a.ordre - b.ordre);
  const seance = await base.seances.get(derniere.seanceId);
  return { series, date: seance?.date };
}

export interface PassageExercice extends Passage {
  seanceId: number;
  series: Serie[];
}

/** Toutes les séances où l'exercice a été fait avant un instant, de la plus ancienne à la plus récente. */
export async function passagesExercice(exerciceId: number, avant: number, exclureSeanceId?: number, base: BaseMuscu = db): Promise<PassageExercice[]> {
  const series = await base.series.where('[exerciceId+faiteA]').between([exerciceId, -Infinity], [exerciceId, avant], true, false).toArray();
  const parSeance = new Map<number, Serie[]>();
  for (const s of series) {
    if (s.seanceId === exclureSeanceId) continue;
    const l = parSeance.get(s.seanceId);
    if (l) l.push(s);
    else parSeance.set(s.seanceId, [s]);
  }
  const seances = await base.seances.bulkGet([...parSeance.keys()]);
  return seances
    .filter((s) => s !== undefined)
    .sort((a, b) => a.debut - b.debut)
    .map((s) => ({ seanceId: s.id!, date: s.date, modeleId: s.modeleId, series: parSeance.get(s.id!)!.sort((a, b) => a.ordre - b.ordre) }));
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
  plan?: Brouillon,
): Promise<{ serie: Serie; records: RecordBattu[] }> {
  return base.transaction('rw', base.seances, base.series, base.reglages, async () => {
    if (plan) await ecrireBrouillon(seanceId, plan, base);
    const seance = await base.seances.get(seanceId);
    if (!seance) throw new Error('Séance introuvable');
    const deLaSeance = await base.series.where('seanceId').equals(seanceId).toArray();
    const deLExo = deLaSeance.filter((s) => s.exerciceId === exerciceId);
    const ordre = deLExo.reduce((m, s) => Math.max(m, s.ordre), -1) + 1;
    // Séance en direct : heure réelle. Séance passée : heure fictive ordonnée.
    const faiteA =
      seance.statut === 'en_cours'
        ? Math.max(Date.now(), ...deLaSeance.map((s) => s.faiteA + 1))
        : Math.max(seance.debut, ...deLaSeance.map((s) => s.faiteA)) + 60_000;
    const serie: Serie = {
      seanceId,
      exerciceId,
      ordre,
      charge: valeurs.charge,
      reps: valeurs.reps,
      echauffement: valeurs.echauffement,
      ...(valeurs.degressive ? { degressive: true } : {}),
      // 0 rep : la barre n'est pas montée.
      ...(valeurs.reps === 0 ? { echec: true } : {}),
      faiteA,
    };
    serie.id = (await base.series.add(serie)) as number;
    if (!seance.exercices.includes(exerciceId)) {
      await base.seances.update(seanceId, { exercices: [...seance.exercices, exerciceId] });
    }
    const hist = await historiqueAvant(exerciceId, faiteA, serie.id, base);
    return { serie, records: recordsBattus(serie, hist, hist.filter((s) => s.seanceId !== seanceId)) };
  });
}

export async function modifierSerie(id: number, modif: Partial<Pick<Serie, 'charge' | 'reps' | 'echauffement' | 'echec'>>, base: BaseMuscu = db) {
  await base.series.update(id, modif);
}

export async function supprimerSerie(id: number, base: BaseMuscu = db): Promise<Serie | undefined> {
  return base.transaction('rw', base.series, async () => {
    const s = await base.series.get(id);
    if (s) await base.series.delete(id);
    return s;
  });
}

/** Rend une série supprimée, si sa séance existe toujours (sinon elle serait orpheline). */
export async function restaurerSerie(s: Serie, base: BaseMuscu = db): Promise<boolean> {
  return base.transaction('rw', base.seances, base.series, async () => {
    const seance = await base.seances.get(s.seanceId);
    if (!seance) return false;
    // Une série validée entre-temps a pu prendre son rang : celles qui suivent se décalent.
    const voisines = await base.series.where('seanceId').equals(s.seanceId).filter((x) => x.exerciceId === s.exerciceId && x.id !== s.id).toArray();
    if (voisines.some((x) => x.ordre === s.ordre)) await base.series.bulkPut(voisines.filter((x) => x.ordre >= s.ordre).map((x) => ({ ...x, ordre: x.ordre + 1 })));
    await base.series.put(s);
    if (!seance.exercices.includes(s.exerciceId)) await base.seances.update(s.seanceId, { exercices: [...seance.exercices, s.exerciceId] });
    return true;
  });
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
  supersets?: number[][];
  series: Serie[];
}

/** Retire un exercice de la séance (et ses séries). Renvoie de quoi annuler. */
export async function retirerExercice(seanceId: number, exerciceId: number, base: BaseMuscu = db): Promise<AnnulationRetrait> {
  return base.transaction('rw', base.seances, base.series, async () => {
    const s = await base.seances.get(seanceId);
    if (!s) throw new Error('Séance introuvable');
    const series = await base.series.where('seanceId').equals(seanceId).filter((x) => x.exerciceId === exerciceId).toArray();
    await base.series.bulkDelete(series.map((x) => x.id!));
    await base.seances.update(seanceId, { exercices: s.exercices.filter((e) => e !== exerciceId), supersets: sortir(s.supersets, exerciceId) });
    return { seanceId, exercices: s.exercices, supersets: s.supersets, series };
  });
}

export async function annulerRetrait(a: AnnulationRetrait, base: BaseMuscu = db) {
  await base.transaction('rw', base.seances, base.series, async () => {
    const s = await base.seances.get(a.seanceId);
    if (!s) return;
    // Un exercice ajouté entre-temps reste.
    const exercices = [...a.exercices, ...s.exercices.filter((e) => !a.exercices.includes(e))];
    await base.seances.update(a.seanceId, { exercices, supersets: a.supersets });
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
    await base.seances.update(seanceId, { exercices: regrouper(l, s.supersets) });
    return s.exercices;
  });
}

export type AnnulationSuperset = Required<Pick<Seance, 'exercices'>> & Pick<Seance, 'supersets' | 'supersetsModifies'>;

async function changerSupersets(seanceId: number, f: (s: Seance) => number[][], base: BaseMuscu): Promise<AnnulationSuperset | undefined> {
  return base.transaction('rw', base.seances, async () => {
    const s = await base.seances.get(seanceId);
    if (!s) return undefined;
    const supersets = normaliser(f(s), s.exercices);
    await base.seances.update(seanceId, { supersets, supersetsModifies: true, exercices: regrouper(s.exercices, supersets) });
    return { exercices: s.exercices, supersets: s.supersets, supersetsModifies: s.supersetsModifies };
  });
}

/** Enchaîne deux exercices de la séance en superset ; renvoie de quoi annuler. */
export const lierExercices = (seanceId: number, a: number, b: number, base: BaseMuscu = db) =>
  changerSupersets(seanceId, (s) => lier(normaliser(s.supersets, s.exercices), a, b), base);

/** Sort un exercice de son superset ; renvoie de quoi annuler. */
export const sortirDuSuperset = (seanceId: number, exerciceId: number, base: BaseMuscu = db) =>
  changerSupersets(seanceId, (s) => sortir(normaliser(s.supersets, s.exercices), exerciceId), base);

export async function annulerSuperset(seanceId: number, a: AnnulationSuperset, base: BaseMuscu = db) {
  await base.transaction('rw', base.seances, async () => {
    const s = await base.seances.get(seanceId);
    if (!s) return;
    // Un exercice ajouté ou retiré entre-temps le reste.
    const exercices = [...a.exercices.filter((e) => s.exercices.includes(e)), ...s.exercices.filter((e) => !a.exercices.includes(e))];
    await base.seances.update(seanceId, { exercices, supersets: a.supersets, supersetsModifies: a.supersetsModifies });
  });
}

/** « Terminer » touché longtemps après la dernière série (douche, trajet) : la séance finit à cette série. */
const TRAINE_MS = 20 * 60_000;

/** Au-delà de ce temps sans rien valider, la séance a été oubliée ouverte. */
const OUBLI_MS = 3 * 3600_000;

/**
 * Termine la séance. Plus de 20 min après la dernière série, elle finit à cette série (plus le cardio), pas maintenant. Les exercices sans aucune série sont retirés de la liste.
 * Une séance totalement vide (ni série ni cardio) est supprimée : renvoie false.
 */
export async function terminerSeance(seanceId: number, base: BaseMuscu = db): Promise<boolean> {
  return base.transaction('rw', base.seances, base.series, base.cardio, base.reglages, async () => {
    const s = await base.seances.get(seanceId);
    if (!s) return false;
    const series = await base.series.where('seanceId').equals(seanceId).toArray();
    const cardio = await base.cardio.where('seanceId').equals(seanceId).toArray();
    await base.reglages.delete(cleBrouillon(seanceId));
    if (series.length === 0 && cardio.length === 0) {
      await base.seances.delete(seanceId);
      return false;
    }
    const faits = new Set(series.map((x) => x.exerciceId));
    const derniere = series.reduce((m, x) => Math.max(m, x.faiteA), s.debut);
    const activite = derniere + cardio.reduce((t, c) => t + c.dureeSec * 1000, 0);
    const maintenant = Date.now();
    await base.seances.update(seanceId, {
      statut: 'terminee',
      fin: s.statut !== 'en_cours' ? (s.fin ?? derniere) : maintenant - activite > TRAINE_MS ? activite : maintenant,
      exercices: s.exercices.filter((e) => faits.has(e)),
    });
    return true;
  });
}

/** Dernier signe de vie d'une séance : sa dernière série, sinon son début. */
async function derniereActivite(s: Seance, base: BaseMuscu): Promise<number> {
  const series = await base.series.where('seanceId').equals(s.id!).toArray();
  return series.reduce((m, x) => Math.max(m, x.faiteA), Math.max(s.debut, s.repriseLe ?? 0));
}

/**
 * Clôt la séance en cours si elle est oubliée (plus de 3 h sans série). Renvoie de quoi
 * la rouvrir ; `gardee` est faux si elle était vide et a donc été supprimée.
 */
export async function cloreSiOubliee(base: BaseMuscu = db): Promise<{ seance: Seance; brouillon?: unknown; gardee: boolean } | undefined> {
  const seance = await seanceEnCours(base);
  if (!seance || Date.now() - (await derniereActivite(seance, base)) <= OUBLI_MS) return undefined;
  const brouillon = (await base.reglages.get(cleBrouillon(seance.id!)))?.valeur;
  const gardee = await terminerSeance(seance.id!, base);
  return { seance, brouillon, gardee };
}

/** Annule la clôture automatique : la séance redevient en cours, avec ce qu'il restait à faire. */
export async function rouvrirSeance(seance: Seance, brouillon: unknown, base: BaseMuscu = db) {
  await base.transaction('rw', base.seances, base.reglages, async () => {
    if (await seanceEnCours(base)) return;
    await base.seances.put({ ...seance, statut: 'en_cours', repriseLe: Date.now() });
    if (brouillon !== undefined) await base.reglages.put({ cle: cleBrouillon(seance.id!), valeur: brouillon });
  });
}

/** Moment où la séance est entrée dans l'appli : c'est lui qui compte pour savoir si elle a été copiée. */
export const enregistreeLe = (s: Pick<Seance, 'saisieLe' | 'fin' | 'debut'>): number => s.saisieLe ?? s.fin ?? s.debut;

/** Au lancement : une séance saisie après coup, ouverte puis abandonnée sans série (appli fermée), ne reste pas. */
export async function nettoyerVides(base: BaseMuscu = db): Promise<void> {
  for (const s of await base.seances.filter((x) => x.saisieLe !== undefined).toArray()) await supprimerSiVide(s.id!, base);
}

/** Supprime une séance terminée qui ne contient ni série ni cardio (séance passée ouverte puis quittée). */
export async function supprimerSiVide(seanceId: number, base: BaseMuscu = db): Promise<boolean> {
  return base.transaction('rw', base.seances, base.series, base.cardio, base.reglages, async () => {
    const s = await base.seances.get(seanceId);
    if (!s || s.statut !== 'terminee') return false;
    if (await base.series.where('seanceId').equals(seanceId).count()) return false;
    if (await base.cardio.where('seanceId').equals(seanceId).count()) return false;
    await base.reglages.delete(cleBrouillon(seanceId));
    await base.seances.delete(seanceId);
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
    // Une autre séance a commencé entre-temps : celle-ci revient terminée, jamais deux en cours.
    const autre = i.seance.statut === 'en_cours' && !!(await seanceEnCours(base));
    await base.seances.put(autre ? { ...i.seance, statut: 'terminee', fin: i.series.reduce((m, x) => Math.max(m, x.faiteA), i.seance.debut) } : i.seance);
    await base.series.bulkPut(i.series);
    await base.cardio.bulkPut(i.cardio);
    if (i.brouillon !== undefined) await base.reglages.put({ cle: cleBrouillon(i.seance.id!), valeur: i.brouillon });
  });
}

/** Identité d'une séance pour la fusion : stable même si sa date change. */
export const cleSeance = (s: Pick<Seance, 'uid' | 'debut'>) => s.uid ?? `d${s.debut}`;

/**
 * Change la date d'une séance. Les horodatages (début, fin, séries) sont décalés
 * d'autant pour garder un historique cohérent (pré-remplissage, records).
 */
export async function changerDateSeance(seanceId: number, date: string, base: BaseMuscu = db) {
  await base.transaction('rw', base.seances, base.series, base.cardio, async () => {
    const s = await base.seances.get(seanceId);
    if (!s || s.date === date) return;
    const delta = versDate(date).getTime() - versDate(s.date).getTime();
    // L'identité d'origine reste : une copie faite avant ne la doublera pas à la fusion.
    await base.seances.update(seanceId, { uid: cleSeance(s), date, debut: s.debut + delta, fin: s.fin === undefined ? undefined : s.fin + delta });
    const series = await base.series.where('seanceId').equals(seanceId).toArray();
    await base.series.bulkPut(series.map((x) => ({ ...x, faiteA: x.faiteA + delta })));
    await base.cardio.where('seanceId').equals(seanceId).modify({ date });
  });
}

export interface AnnulationRemplacement {
  seanceId: number;
  exercices: number[];
  remplacements?: { [ancien: number]: number };
  supersets?: number[][];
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
    const faites = await base.series.where('seanceId').equals(seanceId).filter((x) => x.exerciceId === ancienId).toArray();
    const nbFaites = faites.length;
    const l = s.exercices.filter((e) => e !== nouveauId);
    const i = l.indexOf(ancienId);
    if (nbFaites > 0) l.splice(i + 1, 0, nouveauId);
    else l.splice(i, 1, nouveauId);
    // Seules les séries de travail passent au remplaçant, qui garde ses propres échauffements.
    const avantAncien = (await derniereFois(ancienId, Date.now() + 60_000, seanceId, base, s.modeleId)).series.filter((x) => !x.degressive);
    const avantNouveau = (await derniereFois(nouveauId, Date.now() + 60_000, seanceId, base, s.modeleId)).series;
    const echauffements = (x: Serie[]) => x.filter((y) => y.echauffement).length;
    const prevues = b.nb[ancienId] ?? Math.max(nbFaites, avantAncien.length || 3);
    let travail = 0;
    for (let k = nbFaites; k < prevues; k++) {
      const v = b.val[ancienId]?.[k];
      if (!v?.degressive && !(v?.echauffement ?? avantAncien[k]?.echauffement ?? false)) travail++;
    }
    b.nb[nouveauId] = Math.max(1, travail) + echauffements(avantNouveau);
    if (nbFaites > 0) b.nb[ancienId] = nbFaites;
    else delete b.nb[ancienId];
    delete b.val[ancienId];
    delete b.val[nouveauId];
    // Remplacement à la place (rien de fait sur l'ancien) : on le retient pour
    // proposer ensuite de mettre le modèle à jour. Remplacer un remplaçant
    // remonte jusqu'à l'exercice d'origine.
    const remplacements = { ...(s.remplacements ?? {}) };
    if (nbFaites === 0) {
      const origine = Object.keys(remplacements).map(Number).find((k) => remplacements[k] === ancienId) ?? ancienId;
      remplacements[origine] = nouveauId;
    }
    const supersets = remplacerDans(s.supersets, ancienId, nouveauId);
    await base.seances.update(seanceId, { exercices: regrouper(l, supersets), remplacements, supersets });
    await ecrireBrouillon(seanceId, b, base);
    return { seanceId, exercices: s.exercices, remplacements: s.remplacements, supersets: s.supersets, brouillon: brouillonAvant };
  });
}

export async function annulerRemplacement(a: AnnulationRemplacement, base: BaseMuscu = db) {
  await base.transaction('rw', base.seances, base.series, base.reglages, async () => {
    if (!(await base.seances.get(a.seanceId))) return;
    // Un exercice qui a reçu des séries depuis (le remplaçant) reste dans la séance.
    const faits = new Set((await base.series.where('seanceId').equals(a.seanceId).toArray()).map((x) => x.exerciceId));
    const exercices = [...a.exercices, ...[...faits].filter((e) => !a.exercices.includes(e))];
    await base.seances.update(a.seanceId, { exercices, remplacements: a.remplacements, supersets: a.supersets });
    if (a.brouillon !== undefined) await base.reglages.put({ cle: cleBrouillon(a.seanceId), valeur: a.brouillon });
  });
}

/**
 * Changements à proposer pour le modèle d'une séance (voir `changementsModele`) :
 * un exercice sauté ou fait avec moins de séries ne compte jamais.
 */
export async function changementsSeance(seanceId: number, base: BaseMuscu = db): Promise<Changement[]> {
  const s = await base.seances.get(seanceId);
  if (!s || s.modeleId === undefined) return [];
  const m = await base.modeles.get(s.modeleId);
  if (!m) return [];
  const nb = new Map<number, number>();
  for (const x of await base.series.where('seanceId').equals(seanceId).toArray()) {
    if (!x.echauffement && !x.degressive) nb.set(x.exerciceId, (nb.get(x.exerciceId) ?? 0) + 1);
  }
  const res = changementsModele(m.items, s.exercices, nb, s.remplacements ?? {});
  const supersets = s.supersetsModifies ? supersetsModifies(m.supersets, s.supersets, new Set(nb.keys()), s.remplacements) : null;
  if (!supersets) return res;
  // Lier deux exercices les rapproche : inutile de proposer en plus ce même nouvel ordre.
  const ordre = regrouper(m.items.map((i) => i.exerciceId), supersets).join();
  return [...res.filter((c) => c.type !== 'ordre' || c.ordre.join() !== ordre), { type: 'supersets', supersets }];
}

/** Applique au modèle de la séance les changements retenus ; renvoie les anciens items (pour « Annuler »). */
export async function mettreAJourModele(
  seanceId: number,
  changements: Changement[],
  base: BaseMuscu = db,
): Promise<{ modeleId: number; items: ItemModele[]; supersets?: number[][] } | null> {
  if (changements.length === 0) return null;
  return base.transaction('rw', base.seances, base.modeles, async () => {
    const s = await base.seances.get(seanceId);
    const m = s?.modeleId !== undefined ? await base.modeles.get(s.modeleId) : undefined;
    if (!m) return null;
    const items = appliquerChangements(m.items, changements);
    let supersets = changements.find((c) => c.type === 'supersets')?.supersets ?? m.supersets;
    for (const c of changements) if (c.type === 'remplacement') supersets = remplacerDans(supersets, c.ancien, c.nouveau);
    const ordre = regrouper(items.map((i) => i.exerciceId), supersets);
    items.sort((a, b) => ordre.indexOf(a.exerciceId) - ordre.indexOf(b.exerciceId));
    await base.modeles.update(m.id!, { items, supersets: normaliser(supersets, ordre) });
    return { modeleId: m.id!, items: m.items, supersets: m.supersets };
  });
}
