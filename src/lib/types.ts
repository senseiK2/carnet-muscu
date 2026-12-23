// Modèle de données de l'application. Une série = une ligne ; toutes les
// statistiques sont recalculées à partir des séries, jamais stockées en double.

export const MUSCLES = [
  'Pectoraux',
  'Épaules',
  'Triceps',
  'Dorsaux',
  'Haut du dos',
  'Trapèzes',
  'Lombaires',
  'Biceps',
  'Avant-bras',
  'Quadriceps',
  'Ischios',
  'Fessiers',
  'Mollets',
  'Adducteurs',
  'Abducteurs',
  'Abdos',
  'Cou',
] as const;
export type Muscle = (typeof MUSCLES)[number];

export const MATERIELS = [
  'Barre',
  'Barre EZ',
  'Haltères',
  'Machine',
  'Poulie',
  'Poids du corps',
  'Kettlebell',
  'Élastique',
  'Autre',
] as const;
export type Materiel = (typeof MATERIELS)[number];

export interface Exercice {
  id?: number;
  nom: string;
  musclesPrincipaux: Muscle[];
  musclesSecondaires: Muscle[];
  materiel: Materiel;
  /** Nom du fichier image de la bibliothèque (dans public/exercices/). */
  image?: string;
  /** Photo prise par l'utilisateur (exercices perso). */
  photo?: Blob;
  reposSec: number;
  perso: boolean;
  masque: boolean;
  /** Identifiant de l'exercice dans free-exercise-db (bibliothèque uniquement). */
  source?: string;
  /** Réglage à retrouver à chaque séance : « siège cran 4 », « prise large ». */
  note?: string;
}

export interface ItemModele {
  exerciceId: number;
  series: number;
  /** Reps visées par série de travail ; absent = comme la dernière fois. */
  reps?: number;
  reposSec?: number;
}

export interface Modele {
  id?: number;
  nom: string;
  items: ItemModele[];
  /** Exercices enchaînés sans repos (voir superset.ts). */
  supersets?: number[][];
  /** Création par l'utilisateur : un modèle tout neuf est proposé d'abord. */
  creeLe?: number;
}

export type StatutSeance = 'en_cours' | 'terminee';

export interface Seance {
  id?: number;
  /** Identité stable, quand le début ne suffit pas (voir cleSeance). */
  uid?: string;
  /** AAAA-MM-JJ en heure locale. */
  date: string;
  modeleId?: number;
  /** Séance saisie après coup : quand (pour le rappel de copie). */
  saisieLe?: number;
  /** Séance oubliée puis reprise : quand (elle n'est pas refermée aussitôt). */
  repriseLe?: number;
  debut: number;
  fin?: number;
  statut: StatutSeance;
  exercices: number[];
  /** Remplacements faits pendant la séance : exercice du modèle → remplaçant (champ non indexé). */
  remplacements?: { [ancien: number]: number };
  /** Exercices enchaînés sans repos (voir superset.ts). */
  supersets?: number[][];
  /** Supersets changés pendant la séance : on propose alors de mettre le modèle à jour. */
  supersetsModifies?: boolean;
}

export interface Serie {
  id?: number;
  seanceId: number;
  exerciceId: number;
  ordre: number;
  charge: number;
  reps: number;
  echauffement: boolean;
  /** Série dégressive : enchaînée après une autre, plus léger, sans repos. Elle compte avec elle. */
  degressive?: boolean;
  /** Menée jusqu'à l'échec (0 rep : barre ratée). */
  echec?: boolean;
  faiteA: number;
}

export interface Poids {
  id?: number;
  date: string;
  kg: number;
}

export interface Cardio {
  id?: number;
  date: string;
  seanceId?: number;
  type: string;
  dureeSec: number;
  distanceM?: number;
  niveau?: string;
  fcMoy?: number;
  calories?: number;
}

export interface Reglage {
  cle: string;
  valeur: unknown;
}

/** Une série « à faire » (pas encore validée) : charge et reps proposées. */
export interface SerieProposee {
  charge: number;
  reps: number;
  echauffement: boolean;
  degressive?: boolean;
  /** Valeurs proposées avant que l'utilisateur ne les modifie sur cette ligne. */
  propose?: { charge: number; reps: number };
}
