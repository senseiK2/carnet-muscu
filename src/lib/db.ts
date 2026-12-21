// Base IndexedDB (Dexie). Toute évolution du schéma passera par une nouvelle
// version Dexie (this.version(2).stores(...).upgrade(...)) avec migration.

import Dexie, { type EntityTable } from 'dexie';
import type { Cardio, Exercice, Modele, Poids, Reglage, Seance, Serie } from './types';
import bibliotheque from '../data/exercices.json';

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
export const CARDIO_BIBLIOTHEQUE = bibliotheque.cardio as { source: string; nom: string; image?: string }[];

/** Modèles par défaut (modifiables) : identifiants free-exercise-db et nombre de séries. */
export const MODELES_PAR_DEFAUT: { nom: string; items: [string, number][] }[] = [
  {
    nom: 'Push A',
    items: [
      ['Barbell_Bench_Press_-_Medium_Grip', 4],
      ['Incline_Dumbbell_Press', 3],
      ['Standing_Military_Press', 3],
      ['Side_Lateral_Raise', 4],
      ['Dips_-_Triceps_Version', 3],
      ['Triceps_Pushdown_-_Rope_Attachment', 3],
    ],
  },
  {
    nom: 'Pull A',
    items: [
      ['Pullups', 4],
      ['Bent_Over_Barbell_Row', 4],
      ['Wide-Grip_Lat_Pulldown', 3],
      ['Seated_Cable_Rows', 3],
      ['Face_Pull', 3],
      ['Barbell_Curl', 3],
      ['Hammer_Curls', 3],
    ],
  },
  {
    nom: 'Legs A',
    items: [
      ['Barbell_Squat', 4],
      ['Romanian_Deadlift', 3],
      ['Leg_Press', 3],
      ['Lying_Leg_Curls', 3],
      ['Leg_Extensions', 3],
      ['Standing_Calf_Raises', 4],
    ],
  },
];

/**
 * Premier lancement : insère la bibliothèque et les modèles par défaut, dans
 * une seule transaction. Sans effet si la base contient déjà des exercices.
 */
export async function initialiserBase(base: BaseMuscu = db): Promise<boolean> {
  return base.transaction('rw', base.exercices, base.modeles, base.reglages, async () => {
    if ((await base.exercices.count()) > 0) return false;
    const ids = await base.exercices.bulkAdd(
      BIBLIOTHEQUE.map((e) => ({
        nom: e.nom,
        musclesPrincipaux: e.musclesPrincipaux,
        musclesSecondaires: e.musclesSecondaires,
        materiel: e.materiel,
        image: e.image,
        reposSec: e.reposSec,
        perso: false,
        masque: false,
        source: e.source,
      })),
      { allKeys: true },
    );
    const parSource = new Map(BIBLIOTHEQUE.map((e, i) => [e.source, ids[i] as number]));
    if ((await base.modeles.count()) === 0) {
      await base.modeles.bulkAdd(
        MODELES_PAR_DEFAUT.map((m) => ({
          nom: m.nom,
          items: m.items
            .filter(([src]) => parSource.has(src))
            .map(([src, series]) => ({ exerciceId: parSource.get(src)!, series })),
        })),
      );
    }
    await base.reglages.put({ cle: 'installeLe', valeur: Date.now() });
    return true;
  });
}
