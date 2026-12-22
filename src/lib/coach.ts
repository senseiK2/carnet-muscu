// Conseils de charge, en logique pure (testée). L'appli propose, l'utilisateur décide :
// rien n'est appliqué sans un tap, et chaque conseil dit pourquoi en une phrase.
//
// Principe : double progression. On garde la charge tant que toutes les séries n'ont
// pas atteint le haut de la fourchette de reps ; ensuite, un cran de plus.

import type { Serie } from './types';
import { seriesPleines } from './calculs';
import { ecartJours } from './dates';

/** Une séance passée de l'exercice. */
export interface Passage {
  date: string;
  modeleId?: number;
  series: Pick<Serie, 'charge' | 'reps' | 'echauffement' | 'degressive'>[];
}

export interface Conseil {
  genre: 'reprise' | 'retour' | 'monter' | 'stagne' | 'suite';
  /** Charge à remplacer sur les séries à faire. */
  avant: number;
  charge: number;
  /** Reps à proposer avec la nouvelle charge ; absent : inchangées. */
  reps?: number;
  /** Pourquoi, en une phrase. */
  raison: string;
  /** Verbe du bouton : « Essayer 75 kg ». */
  verbe: string;
}

const arrondirAuPas = (n: number, pas: number, f: (x: number) => number = Math.round) => Math.round(f(n / pas + (f === Math.floor ? 1e-9 : 0)) * pas * 100) / 100;

/** Charge unique de toutes les séries de travail, ou null (pyramide, séance vide, sans charge). */
function chargeUnique(p: Passage): number | null {
  const l = seriesPleines(p.series).filter((s) => s.reps > 0);
  const c = l[0]?.charge ?? 0;
  return c > 0 && l.every((s) => s.charge === c) ? c : null;
}
const repsDe = (p: Passage) => seriesPleines(p.series).map((s) => s.reps);
const somme = (l: number[]) => l.reduce((a, b) => a + b, 0);

/** Un cran : le pas réglé, ou 2,5 % pour les charges lourdes (180 kg à la presse : 5 kg). */
export function cran(charge: number, pas: number): number {
  return Math.max(pas, arrondirAuPas(charge * 0.025, pas));
}

/**
 * Reps à tenir sur toutes les séries avant de monter.
 * - reps visées réglées : celles-ci (2 de plus si le cran dépasse 8 % de la charge) ;
 * - sinon, une fourchette partant de la plus petite série faite à cette charge : le cran
 *   doit laisser à peu près le même nombre de reps (estimation d'Epley).
 */
export function repsPourMonter(charge: number, pas: number, o: { repsVisees?: number; depart: number }): { bas: number; haut: number } {
  const saut = cran(charge, pas) / charge;
  if (o.repsVisees) return { bas: o.repsVisees, haut: o.repsVisees + (saut >= 0.08 ? 2 : 0) };
  const bas = Math.min(12, Math.max(5, o.depart));
  return { bas, haut: Math.min(bas + 4, Math.ceil(bas + saut * (30 + bas) - 1e-9)) };
}

const duree = (jours: number) => (jours < 56 ? `${Math.round(jours / 7)} semaines` : `${Math.round(jours / 30)} mois`);

/**
 * Conseil avant la première série de l'exercice, ou null. Première règle vraie :
 * 1. plus de 3 semaines d'arrêt : reprendre à 90 % (80 % après 8 semaines) ;
 * 2. dernière fois nettement plus légère (semaine allégée, reprise) : revenir à la vraie charge ;
 * 3. toutes les séries ont atteint le haut de la fourchette : un cran de plus ;
 * 4. quatre séances de suite sans une rep de plus : le dire, et proposer d'alléger une fois.
 * `passages` : séances de l'exercice, de la plus ancienne à la plus récente.
 */
export function conseilSeance(
  passages: Passage[],
  o: { aujourdhui: string; pas: number; series?: number; repsVisees?: number; modeleId?: number; chargeMin?: number },
): Conseil | null {
  if (passages.length === 0) return null;
  // Jour lourd et jour léger ne se mélangent pas : on suit d'abord les séances du même modèle.
  const duModele = passages.filter((p) => o.modeleId !== undefined && p.modeleId === o.modeleId);
  const piste = duModele.length ? duModele : passages;
  const ref = piste[piste.length - 1];
  const c = chargeUnique(ref);
  if (c === null) return null;
  const vers = (n: number) => Math.max(o.chargeMin ?? 0, arrondirAuPas(n, o.pas, Math.floor));

  const jours = ecartJours(passages[passages.length - 1].date, o.aujourdhui);
  if (jours > 21) {
    const charge = vers(c * (jours > 56 ? 0.8 : 0.9));
    return charge > 0 && charge < c ? { genre: 'reprise', avant: c, charge, raison: `${duree(jours)} sans cet exercice.`, verbe: 'Reprendre à' } : null;
  }

  // Les deux séances d'avant la dernière, sur six semaines : était-ce plus lourd ?
  const lourdes = piste.slice(-3, -1).filter((p) => ecartJours(p.date, ref.date) <= 42);
  const avant = lourdes.reduce<Passage | null>((m, p) => ((chargeUnique(p) ?? 0) > (m ? chargeUnique(m)! : 0) ? p : m), null);
  if (avant) {
    const lourd = chargeUnique(avant)!;
    // Beaucoup plus de reps qu'avant : c'est un choix (séries plus longues), pas une semaine légère.
    const autreFormat = Math.min(...repsDe(ref)) >= Math.min(...repsDe(avant)) + 3;
    if (c <= lourd * 0.93 && !autreFormat) return { genre: 'retour', avant: c, charge: lourd, raison: 'Plus léger la dernière fois.', verbe: 'Revenir à' };
  }

  // Séances consécutives à cette charge, jusqu'à la dernière.
  let k = piste.length - 1;
  while (k > 0 && chargeUnique(piste[k - 1]) === c) k--;
  const memes = piste.slice(k);
  const reps = repsDe(ref);
  const complete = reps.length >= Math.max(2, o.series ?? 0);
  const { bas, haut } = repsPourMonter(c, o.pas, { repsVisees: o.repsVisees, depart: Math.min(...repsDe(memes[0])) });
  const tient = (p: Passage) => repsDe(p).length >= Math.max(2, o.series ?? 0) && repsDe(p).every((r) => r >= haut);
  if (complete && tient(ref)) {
    // Déjà proposé la fois d'avant et pas suivi, sans progrès depuis : on n'insiste pas.
    const precedente = memes[memes.length - 2];
    if (precedente && tient(precedente) && somme(reps) <= somme(repsDe(precedente))) return null;
    return {
      genre: 'monter',
      avant: c,
      charge: Math.round((c + cran(c, o.pas)) * 100) / 100,
      reps: bas,
      raison: `${Math.min(...reps)} reps tenues partout la dernière fois.`,
      verbe: 'Essayer',
    };
  }

  if (memes.length >= 4) {
    const quatre = memes.slice(-4);
    const n = Math.min(...quatre.map((p) => repsDe(p).length));
    const total = quatre.map((p) => somme(repsDe(p).slice(0, n)));
    const charge = vers(c * 0.9);
    if (Math.max(...total.slice(1)) <= total[0] && charge > 0 && charge < c)
      return { genre: 'stagne', avant: c, charge, raison: '4 séances sans une rep de plus.', verbe: 'Alléger à' };
  }
  return null;
}

/**
 * Pendant l'exercice : la série qu'on vient de faire est loin du compte (3 reps ou plus en
 * moins) ; on propose une charge qui remet dans la fourchette, environ 4 % par rep manquante.
 */
export function conseilSuite(faite: { charge: number; reps: number }, o: { visees?: number; prochaine: number; pas: number; chargeMin?: number }): Conseil | null {
  const { visees, prochaine, pas } = o;
  if (!visees || faite.charge <= 0 || prochaine !== faite.charge || faite.reps > visees - 3) return null;
  const charge = Math.max(o.chargeMin ?? 0, arrondirAuPas(faite.charge * (1 - 0.04 * Math.min(6, visees - faite.reps)), pas, Math.floor));
  if (charge <= 0 || charge >= faite.charge) return null;
  return { genre: 'suite', avant: faite.charge, charge, reps: visees, raison: `${faite.reps} au lieu de ${visees}.`, verbe: 'Continuer à' };
}

/**
 * Montée en charge avant la première série de travail : plus c'est lourd (peu de reps),
 * plus il y a de paliers, avec de moins en moins de reps. Muscle déjà chaud : un seul palier.
 */
export function montee(charge: number, reps: number, o: { pas: number; barre?: number; dejaChaud?: boolean }): { charge: number; reps: number }[] {
  if (charge <= 0) return [];
  const paliers: [number, number][] = o.dejaChaud
    ? [[0.7, 5]]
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
