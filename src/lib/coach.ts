// Conseils de charge, en logique pure (testée). L'appli propose, l'utilisateur décide :
// rien n'est appliqué sans un tap, et chaque conseil dit pourquoi en une phrase.
//
// Principe : double progression. On garde la charge tant que toutes les séries n'ont
// pas atteint l'objectif de reps, toujours affiché (« Vise 12 partout ») ; ensuite, un cran de plus.
// Aux tractions et aux dips, la charge notée est un lest : les pourcentages portent sur le total,
// poids du corps compris (`corps`).

import type { Serie } from './types';
import { seriesPleines } from './calculs';
import { ajouterJours, ecartJours } from './dates';
import { nombre } from './format';

/** Une séance passée de l'exercice. */
export interface Passage {
  date: string;
  modeleId?: number;
  series: Pick<Serie, 'charge' | 'reps' | 'echauffement' | 'degressive'>[];
}

export interface Conseil {
  genre: 'reprise' | 'rate' | 'retour' | 'monter' | 'stagne' | 'serie' | 'suite';
  /** Charge prévue sur la prochaine série : le conseil ne vaut que si elle n'a pas été changée. */
  avant: number;
  charge: number;
  /** Reps à proposer avec la nouvelle charge ; absent : inchangées. */
  reps?: number;
  /** S'applique à toutes les séries à faire, même prévues à une autre charge. */
  tout?: boolean;
  /** Pourquoi, en une phrase. */
  raison: string;
  /** Texte du bouton : « Essayer 75 kg ». */
  bouton: string;
}

/** Sans record de poids, ce que pèse l'utilisateur. */
export const POIDS_PAR_DEFAUT = 75;
/** À partir de deux semaines sans l'exercice, on ne monte pas ; après trois, on reprend plus léger. */
const JOURS_SANS_MONTER = 14;
const JOURS_REPRISE = 21;
const JOURS_LONGUE_PAUSE = 56;
/** Nettement plus léger : moins de 93 % de la charge. */
const LEGER = 0.93;

const kilos = (n: number) => `${nombre(n, 2)} kg`;
const arrondirAuPas = (n: number, pas: number, f: (x: number) => number = Math.round) => Math.round(f(n / pas + (f === Math.floor ? 1e-9 : 0)) * pas * 100) / 100;
const somme = (l: number[]) => l.reduce((a, b) => a + b, 0);
const repsDe = (p: Passage) => seriesPleines(p.series).map((s) => s.reps);

/** Charge de travail d'une séance : celle du plus grand nombre de séries réussies (la plus lourde à égalité). */
function chargePrincipale(p: Passage): number | null {
  const nb = new Map<number, number>();
  for (const s of seriesPleines(p.series)) if (s.reps > 0) nb.set(s.charge, (nb.get(s.charge) ?? 0) + 1);
  return [...nb].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? null;
}

/** Charge tenue : la première série à la charge de travail arrive aux reps visées, à une près. */
function tenue(p: Passage, visees?: number): boolean {
  const c = chargePrincipale(p);
  const premiere = seriesPleines(p.series).find((s) => s.charge === c && s.reps > 0);
  return !!premiere && premiere.reps >= (visees ?? 1) - 1;
}

/** Un cran : le pas réglé, ou 2,5 % pour les charges lourdes (180 kg à la presse : 5 kg). */
export function cran(charge: number, pas: number): number {
  return Math.max(pas, arrondirAuPas(charge * 0.025, pas));
}

/**
 * Reps à tenir sur toutes les séries avant de monter : l'objectif.
 * - reps visées réglées : celles-ci, plus ce que le cran va coûter au-delà de 3 reps
 *   (élévations à 10 kg, cran de 1 kg, 12 visées : 14) ;
 * - sinon, une fourchette partant de la plus petite série faite à cette charge.
 */
export function repsPourMonter(charge: number, pas: number, o: { repsVisees?: number; depart: number; corps?: number }): { bas: number; haut: number } {
  const total = charge + (o.corps ?? 0);
  const saut = total > 0 ? cran(charge, pas) / total : 0;
  if (o.repsVisees) {
    const cout = Math.ceil(saut * (30 + o.repsVisees) - 3 - 1e-9);
    return { bas: o.repsVisees, haut: o.repsVisees + Math.min(5, Math.max(0, cout)) };
  }
  const bas = Math.max(5, o.depart);
  return { bas, haut: Math.min(bas + 4, Math.ceil(bas + saut * (30 + bas) - 1e-9)) };
}

export interface OptionsConseil {
  aujourdhui: string;
  pas: number;
  series?: number;
  repsVisees?: number;
  modeleId?: number;
  chargeMin?: number;
  /** Poids du corps, quand la charge est un lest. */
  corps?: number;
  /** Tractions, dips : sans charge, on peut proposer d'ajouter du lest. */
  lestable?: boolean;
}

/** Séances du même modèle d'abord : jour lourd et jour léger ne se mélangent pas. */
function pisteDe(passages: Passage[], modeleId?: number): Passage[] {
  const l = passages.filter((p) => modeleId !== undefined && p.modeleId === modeleId);
  return l.length ? l : passages;
}

/** Dernières séances de suite à la même charge que la plus récente. */
function memesCharges(piste: Passage[], c: number): Passage[] {
  let k = piste.length;
  while (k > 0 && chargePrincipale(piste[k - 1]) === c) k--;
  return piste.slice(k);
}

const MIN_REPS_LEST = 10;

/** « Vise 12 partout pour passer à 30 kg. » : ce qu'il faut faire avant de monter. */
export function objectif(passages: Passage[], charge: number, reps: number, o: Omit<OptionsConseil, 'aujourdhui'>): string | null {
  if (charge === 0 && !o.lestable) return o.repsVisees ? `Vise ${o.repsVisees} partout.` : null;
  const premiere = memesCharges(pisteDe(passages, o.modeleId), charge)[0];
  const { haut } = repsPourMonter(charge, o.pas, { repsVisees: o.repsVisees, depart: premiere ? Math.min(...repsDe(premiere)) : reps, corps: o.corps });
  if (charge === 0) return `Vise ${Math.max(MIN_REPS_LEST, haut)} partout pour ajouter ${kilos(o.pas)}.`;
  return `Vise ${haut} partout pour passer à ${kilos(Math.round((charge + cran(charge, o.pas)) * 100) / 100)}.`;
}

const duree = (jours: number) => (jours < JOURS_LONGUE_PAUSE ? `${Math.round(jours / 7)} semaines` : `${Math.round(jours / 30)} mois`);

/**
 * Conseil avant la première série de l'exercice, ou null. Première règle vraie :
 * 1. plus de 3 semaines d'arrêt : reprendre à 90 % (80 % après 8 semaines) ;
 * 2. charge ratée la dernière fois, finie plus léger : reprendre à la dernière charge tenue ;
 * 3. dernière fois nettement plus légère : revenir à la vraie charge, si elle était tenue ;
 * 4. objectif atteint partout : un cran de plus (davantage s'il y avait beaucoup de marge) ;
 * 5. quatre séances de suite sans une rep de plus, et sous les reps visées : alléger une fois,
 *    ou ajouter une série si on a déjà allégé. Ignoré, on n'en reparle que quatre séances plus tard.
 * `passages` : séances de l'exercice, de la plus ancienne à la plus récente.
 */
export function conseilSeance(passages: Passage[], o: OptionsConseil): Conseil | null {
  if (passages.length === 0) return null;
  const piste = pisteDe(passages, o.modeleId);
  const ref = piste[piste.length - 1];
  const faites = seriesPleines(ref.series);
  const principale = chargePrincipale(ref);
  if (principale === null) return null;
  const corps = o.corps ?? 0;
  const visees = o.repsVisees;
  const avant = faites[0].charge;
  const melange = faites.some((s) => s.charge !== avant);
  /** Une part de la charge totale, ramenée à ce qu'on met sur la barre (ou en lest). */
  const part = (c: number, p: number, f?: (x: number) => number) => Math.max(o.chargeMin ?? 0, 0, arrondirAuPas((c + corps) * p - corps, o.pas, f));
  const estLeger = (c: number, lourd: number) => c + corps <= (lourd + corps) * LEGER;

  const jours = ecartJours(passages[passages.length - 1].date, o.aujourdhui);
  if (jours > JOURS_REPRISE) {
    const charge = part(principale, jours > JOURS_LONGUE_PAUSE ? 0.8 : 0.9);
    if (charge >= principale || (charge === 0 && !corps)) return null;
    return { genre: 'reprise', avant, charge, tout: melange, raison: `${duree(jours)} sans cet exercice.`, bouton: charge === 0 ? 'Reprendre sans lest' : `Reprendre à ${kilos(charge)}` };
  }

  if (melange) {
    const premiere = faites[0];
    const ratee = premiere.reps === 0 || (visees !== undefined && premiere.reps <= visees - 3);
    const dessous = Math.max(-1, ...faites.filter((s) => s.charge < avant && s.reps > 0).map((s) => s.charge));
    if (ratee && dessous >= 0) {
      const derniere = piste.slice(0, -1).findLast((p) => ecartJours(p.date, ref.date) <= 42 && tenue(p, visees));
      const connue = derniere ? chargePrincipale(derniere)! : dessous;
      const charge = Math.max(dessous, connue < avant ? connue : arrondirAuPas(avant - cran(avant, o.pas), o.pas));
      const n = premiere.reps;
      return {
        genre: 'rate',
        avant,
        charge,
        ...(visees ? { reps: visees } : {}),
        tout: true,
        raison: n === 0 ? `${kilos(avant)} ratés la dernière fois.` : `${n} rep${n > 1 ? 's' : ''} à ${kilos(avant)} la dernière fois.`,
        bouton: charge === 0 ? 'Reprendre sans lest' : `Reprendre à ${kilos(charge)}`,
      };
    }
    // Charge montée en cours de séance et reps tenues partout : la plus lourde d'entrée.
    const max = Math.max(...faites.map((s) => s.charge));
    if (visees && jours < JOURS_SANS_MONTER && max > avant && faites.length >= Math.max(2, o.series ?? 0) && faites.every((s) => s.reps >= visees))
      return { genre: 'monter', avant, charge: max, reps: visees, tout: true, raison: `${visees} reps tenues partout.`, bouton: `${kilos(max)} partout` };
    // Pyramide, série lourde puis plus légères : c'est un choix, on n'y touche pas.
    return null;
  }

  const c = avant;
  if (c === 0 && !o.lestable) return null;

  // Les deux séances d'avant la dernière, sur six semaines : était-ce plus lourd, et tenu ?
  const lourdes = piste
    .slice(-3, -1)
    .filter((p) => ecartJours(p.date, ref.date) <= 42 && tenue(p, visees))
    // Sans reps visées, beaucoup plus de reps qu'avant est un choix (séries plus longues), pas une semaine légère.
    .filter((p) => visees !== undefined || faites[0].reps < repsDe(p)[0] + 4)
    .map((p) => chargePrincipale(p)!)
    .filter((l) => estLeger(c, l));
  if (lourdes.length) {
    const charge = Math.max(...lourdes);
    return { genre: 'retour', avant: c, charge, raison: 'Plus léger la dernière fois.', bouton: `Revenir à ${kilos(charge)}` };
  }

  const memes = memesCharges(piste, c);
  const reps = repsDe(ref);
  const assez = (p: Passage) => repsDe(p).length >= Math.max(2, o.series ?? 0);
  const { bas, haut } = repsPourMonter(c, o.pas, { repsVisees: visees, depart: Math.min(...repsDe(memes[0])), corps });
  const but = c === 0 ? Math.max(MIN_REPS_LEST, haut) : haut;
  const tient = (p: Passage) => assez(p) && repsDe(p).every((r) => r >= but);
  if (tient(ref)) {
    if (jours >= JOURS_SANS_MONTER) return null;
    // Déjà proposé la fois d'avant et pas suivi, sans progrès depuis : on n'insiste pas.
    const precedente = memes[memes.length - 2];
    if (precedente && tient(precedente) && somme(reps) <= somme(repsDe(precedente))) return null;
    const min = Math.min(...reps);
    const pas = cran(c, o.pas);
    let charge = c + pas;
    if (visees && c > 0 && min >= but + 3) {
      // Beaucoup de marge : la charge qui laisse à peu près les reps visées, 10 % de plus au maximum.
      const visee = ((c + corps) * (1 + min / 30)) / (1 + (visees + 1) / 30);
      charge = Math.max(charge, arrondirAuPas(Math.min(visee, (c + corps) * 1.1) - corps, o.pas, Math.floor));
    } else if (c > 0 && loinDuNiveauAvantPause(passages, c + corps, corps, visees)) charge = c + 2 * pas;
    charge = Math.round(charge * 100) / 100;
    return { genre: 'monter', avant: c, charge, reps: visees ?? bas, raison: `${min} reps tenues partout.`, bouton: c === 0 ? `Ajouter ${kilos(charge)}` : `Essayer ${kilos(charge)}` };
  }

  // Les reps visées sont tenues : ce n'est pas une stagnation, l'objectif affiché suffit.
  if (visees && assez(ref) && reps.every((r) => r >= visees)) return null;
  // Une séance légère toute récente (autre modèle, semaine allégée) : la fatigue est déjà gérée.
  const recents = passages.filter((p) => p.date > ajouterJours(ref.date, -28));
  if (recents.some((p) => estLeger(chargePrincipale(p) ?? Infinity, c))) return null;
  // Séances comparables (autant de séries), et combien depuis la meilleure à cette charge, elle comprise.
  const n = Math.min(reps.length, o.series ?? reps.length);
  const totaux = memes.filter((p) => repsDe(p).length >= n).map((p) => somme(repsDe(p).slice(0, n)));
  const k = totaux.length - totaux.indexOf(Math.max(...totaux));
  if (k < 4 || k % 4 !== 0) return null;
  const raison = `${k} séances sans une rep de plus.`;
  const dejaAllege = piste.some((p) => ecartJours(p.date, ref.date) <= JOURS_LONGUE_PAUSE && estLeger(chargePrincipale(p) ?? Infinity, c));
  const charge = part(c, 0.9, Math.floor);
  if (!dejaAllege && charge < c && (charge > 0 || corps > 0)) return { genre: 'stagne', avant: c, charge, raison, bouton: charge === 0 ? 'Une fois sans lest' : `Alléger à ${kilos(charge)}` };
  // Déjà beaucoup de séries, ou une série ajoutée ce mois-ci : elle n'a pas encore eu le temps d'agir.
  if ((o.series ?? reps.length) >= 6 || recents.some((p) => o.series !== undefined && repsDe(p).length > o.series)) return null;
  return { genre: 'serie', avant: c, charge: c, raison, bouton: 'Ajouter une série' };
}

/** Après une pause de plus de six semaines, on remonte plus vite tant qu'on est loin de son ancien niveau. */
function loinDuNiveauAvantPause(passages: Passage[], total: number, corps: number, visees?: number): boolean {
  const derniere = passages[passages.length - 1].date;
  const i = passages.findLastIndex((p, k) => k > 0 && ecartJours(passages[k - 1].date, p.date) > 42 && ecartJours(p.date, derniere) <= 120);
  if (i < 0) return false;
  const anciennes = passages.slice(0, i).filter((p) => ecartJours(p.date, derniere) <= 365 && tenue(p, visees));
  return anciennes.some((p) => total < 0.9 * (chargePrincipale(p)! + corps));
}

/**
 * Pendant l'exercice : la série qu'on vient de faire est loin du compte (3 reps ou plus en
 * moins) ; on propose une charge qui remet dans la fourchette, environ 4 % par rep manquante.
 */
export function conseilSuite(faite: { charge: number; reps: number }, o: { visees?: number; prochaine: number; pas: number; chargeMin?: number; corps?: number }): Conseil | null {
  const { visees, prochaine, pas } = o;
  const corps = o.corps ?? 0;
  if (!visees || faite.charge <= 0 || prochaine !== faite.charge || faite.reps > visees - 3) return null;
  const vise = (faite.charge + corps) * (1 - 0.04 * Math.min(6, visees - faite.reps)) - corps;
  const charge = Math.max(o.chargeMin ?? 0, 0, arrondirAuPas(vise, pas, Math.floor));
  if (charge >= faite.charge || (charge === 0 && !corps)) return null;
  return { genre: 'suite', avant: faite.charge, charge, reps: visees, raison: `${faite.reps} au lieu de ${visees}.`, bouton: charge === 0 ? 'Continuer sans lest' : `Continuer à ${kilos(charge)}` };
}

/**
 * Montée en charge avant la première série de travail : plus c'est lourd (peu de reps),
 * plus il y a de paliers, avec de moins en moins de reps. Muscle déjà chaud : un palier de
 * moins. Tractions et dips lestés : d'abord sans lest, puis la moitié s'il est lourd.
 */
export function montee(charge: number, reps: number, o: { pas: number; barre?: number; dejaChaud?: boolean; corps?: number }): { charge: number; reps: number }[] {
  if (charge <= 0) return [];
  if (o.corps) {
    const moitie = arrondirAuPas(charge / 2, o.pas);
    return [{ charge: 0, reps: 5 }, ...(charge >= 10 && moitie < charge ? [{ charge: moitie, reps: 2 }] : [])];
  }
  const paliers: [number, number][] = o.dejaChaud
    ? reps <= 5
      ? [[0.6, 4], [0.8, 2]]
      : [[0.7, 5]]
    : reps >= 10
      ? [[0.6, 8]]
      : reps >= 6
        ? [[0.5, 8], [0.75, 4]]
        : [[0.4, 6], [0.6, 4], [0.8, 2]];
  const res: { charge: number; reps: number }[] = [];
  for (const [part, r] of paliers) {
    const c = Math.max(o.barre ?? o.pas, arrondirAuPas(charge * part, o.pas));
    if (c < charge && c !== res.at(-1)?.charge) res.push({ charge: c, reps: r });
  }
  return res;
}
