// Base IndexedDB (Dexie). Toute évolution du schéma passera par une nouvelle
// version Dexie (this.version(2).stores(...).upgrade(...)) avec migration.

import Dexie, { type EntityTable } from 'dexie';
import { normaliser } from './recherche';
import type { Cardio, Exercice, Modele, Poids, Reglage, Seance, Serie } from './types';
import bibliotheque from '../data/exercices.json';
import corrections from '../data/corrections.json';

export class BaseMuscu extends Dexie {
  exercices!: EntityTable<Exercice, 'id'>;
  modeles!: EntityTable<Modele, 'id'>;
  seances!: EntityTable<Seance, 'id'>;
  series!: EntityTable<Serie, 'id'>;
  poids!: EntityTable<Poids, 'id'>;
  cardio!: EntityTable<Cardio, 'id'>;
  reglages!: EntityTable<Reglage, 'cle'>;

  constructor(nom = 'carnet-muscu') {
    super(nom);
    this.version(1).stores({
      exercices: '++id, nom',
      modeles: '++id',
      seances: '++id, date, statut',
      series: '++id, seanceId, exerciceId, [exerciceId+faiteA]',
      poids: '++id, date',
      cardio: '++id, date, seanceId',
      reglages: 'cle',
    });
  }
}

export const db = new BaseMuscu();

/** Toutes les tables, dans l'ordre utilisé pour l'export. */
export const TABLES = ['exercices', 'modeles', 'seances', 'series', 'poids', 'cardio', 'reglages'] as const;
export type NomTable = (typeof TABLES)[number];

export interface EntreeBibliotheque {
  source: string;
  nom: string;
  musclesPrincipaux: Exercice['musclesPrincipaux'];
  musclesSecondaires: Exercice['musclesSecondaires'];
  materiel: Exercice['materiel'];
  reposSec: number;
  image?: string;
}

export const BIBLIOTHEQUE = bibliotheque.exercices as EntreeBibliotheque[];
/** Corrections de la bibliothèque (muscles, repos), appliquées aux bases déjà installées. */
export const CORRECTIONS = corrections as { source: string; v: number; avant: Fiche; apres: Fiche; sansImage?: boolean }[];
interface Fiche {
  p: Exercice['musclesPrincipaux'];
  s: Exercice['musclesSecondaires'];
  r: number;
  m?: Exercice['materiel'];
}
export const CARDIO_BIBLIOTHEQUE = bibliotheque.cardio as { source: string; nom: string; image?: string }[];

/** Modèles par défaut (modifiables) : identifiants free-exercise-db et nombre de séries. */
export const MODELES_PAR_DEFAUT: { nom: string; items: [source: string, series: number, reps?: number][] }[] = [
  {
    nom: 'Push A',
    items: [
      ['Barbell_Bench_Press_-_Medium_Grip', 4, 8],
      ['Incline_Dumbbell_Press', 3, 10],
      ['Standing_Military_Press', 3, 8],
      ['Side_Lateral_Raise', 4, 12],
      ['Dips_-_Triceps_Version', 3],
      ['Triceps_Pushdown_-_Rope_Attachment', 3, 12],
    ],
  },
  {
    nom: 'Pull A',
    items: [
      ['Pullups', 4],
      ['Bent_Over_Barbell_Row', 4, 8],
      ['Wide-Grip_Lat_Pulldown', 3, 10],
      ['Seated_Cable_Rows', 3, 10],
      ['Face_Pull', 3, 12],
      ['Barbell_Curl', 3, 10],
      ['Hammer_Curls', 2, 12],
    ],
  },
  {
    nom: 'Legs A',
    items: [
      ['Barbell_Squat', 4, 8],
      ['Romanian_Deadlift', 3, 8],
      ['Leg_Press', 3, 10],
      ['Lying_Leg_Curls', 3, 12],
      ['Leg_Extensions', 3, 12],
      ['Standing_Calf_Raises', 4, 12],
      ['Cable_Crunch', 3, 12],
    ],
  },
];

const VERSION_BIBLIOTHEQUE = 4;

/**
 * Bibliothèque corrigée ou complétée après coup, une seule fois par version :
 * - 2 : muscles et repos corrigés, champ par champ, seulement là où l'utilisateur n'a rien changé ;
 * - 3 : nouveaux exercices, sauf ceux que l'utilisateur a déjà créés sous le même nom ;
 * - 4 : muscles, repos et matériel corrigés après la relecture des ajouts.
 */
async function corrigerBibliotheque(base: BaseMuscu) {
  const version = ((await base.reglages.get('versionBibliotheque'))?.valeur as number | undefined) ?? 1;
  if (version >= VERSION_BIBLIOTHEQUE) return;
  const pareil = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();
  const installes = await base.exercices.toArray();
  // Dans l'ordre des versions : une base restée longtemps fermée les reçoit l'une après l'autre.
  for (const c of [...CORRECTIONS].sort((x, y) => x.v - y.v)) {
    const e = c.v > version ? installes.find((x) => x.source === c.source) : undefined;
    if (!e) continue;
    const modif: Partial<Exercice> = {
      ...(pareil(e.musclesPrincipaux, c.avant.p) && pareil(e.musclesSecondaires, c.avant.s) ? { musclesPrincipaux: c.apres.p, musclesSecondaires: c.apres.s } : {}),
      ...(e.reposSec === c.avant.r ? { reposSec: c.apres.r } : {}),
      ...(c.apres.m && e.materiel === c.avant.m ? { materiel: c.apres.m } : {}),
      ...(c.sansImage ? { image: undefined } : {}),
    };
    Object.assign(e, modif);
    await base.exercices.update(e.id!, modif);
  }
  const sources = new Set(installes.map((e) => e.source));
  const noms = new Set(installes.map((e) => normaliser(e.nom)));
  await base.exercices.bulkAdd(BIBLIOTHEQUE.filter((e) => !sources.has(e.source) && !noms.has(normaliser(e.nom))).map(exerciceInstalle));
  await base.reglages.put({ cle: 'versionBibliotheque', valeur: VERSION_BIBLIOTHEQUE });
}

const exerciceInstalle = (e: EntreeBibliotheque): Exercice => ({
  nom: e.nom,
  musclesPrincipaux: e.musclesPrincipaux,
  musclesSecondaires: e.musclesSecondaires,
  materiel: e.materiel,
  image: e.image,
  reposSec: e.reposSec,
  perso: false,
  masque: false,
  source: e.source,
});

/** Isolation (élévations, curls, extensions…) : repos court dans la bibliothèque, un seul muscle pour un exercice perso. */
export function estIsolation(e?: Pick<Exercice, 'source' | 'musclesPrincipaux' | 'musclesSecondaires'>): boolean {
  if (!e) return false;
  const b = e.source === undefined ? undefined : BIBLIOTHEQUE.find((x) => x.source === e.source);
  return b ? b.reposSec < 150 : e.musclesPrincipaux.length + e.musclesSecondaires.length <= 1;
}

export { enSecondes } from './calculs';

/**
 * Premier lancement : insère la bibliothèque et les modèles par défaut, dans
 * une seule transaction. Sans effet si la base contient déjà des exercices.
 */
export async function initialiserBase(base: BaseMuscu = db): Promise<boolean> {
  return base.transaction('rw', base.exercices, base.modeles, base.reglages, async () => {
    if ((await base.exercices.count()) > 0) {
      await corrigerBibliotheque(base);
      return false;
    }
    const ids = await base.exercices.bulkAdd(
      BIBLIOTHEQUE.map(exerciceInstalle),
      { allKeys: true },
    );
    const parSource = new Map(BIBLIOTHEQUE.map((e, i) => [e.source, ids[i] as number]));
    if ((await base.modeles.count()) === 0) {
      await base.modeles.bulkAdd(
        MODELES_PAR_DEFAUT.map((m) => ({
          nom: m.nom,
          items: m.items
            .filter(([src]) => parSource.has(src))
            .map(([src, series, reps]) => ({ exerciceId: parSource.get(src)!, series, ...(reps ? { reps } : {}) })),
        })),
      );
    }
    await base.reglages.bulkPut([
      { cle: 'installeLe', valeur: Date.now() },
      { cle: 'versionBibliotheque', valeur: VERSION_BIBLIOTHEQUE },
    ]);
    return true;
  });
}
