// Génère la bibliothèque d'exercices FR à partir de free-exercise-db
// (https://github.com/yuhonas/free-exercise-db, licence Unlicense / domaine public).
//
//   npm run exercices
//
// - sélectionne ~80 exercices (Push / Pull / Legs, machines, abdos, cardio) ;
// - mappe les muscles vers nos noms FR et applique une traduction soignée ;
// - convertit les images en WebP (~20 Ko) dans public/exercices/ ;
// - écrit src/data/exercices.json.
//
// Les téléchargements sont mis en cache dans scripts/.cache/ (ignoré par Git).

import { mkdir, readFile, writeFile, access, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { EN_PLUS } from './exercices-en-plus.mjs';

const ICI = dirname(fileURLToPath(import.meta.url));
const RACINE = join(ICI, '..');
const CACHE = join(ICI, '.cache');
const DOSSIER_IMAGES = join(RACINE, 'public', 'exercices');
const SORTIE = join(RACINE, 'src', 'data', 'exercices.json');
const BASE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main';

// Muscles et repos corrigés à la main (aussi appliqués aux bases déjà installées, voir src/lib/db.ts).
const CORRECTIONS = JSON.parse(await readFile(join(RACINE, 'src', 'data', 'corrections.json'), 'utf8'));

/** Photos rangées à l'envers dans la source : l'arrivée avant le départ. */
const PHOTOS_INVERSEES = new Set(['Upright_Barbell_Row', 'Standing_Dumbbell_Upright_Row', 'Upright_Cable_Row', 'Standing_Low-Pulley_Deltoid_Raise']);

const MUSCLES = {
  abdominals: 'Abdos',
  abductors: 'Abducteurs',
  adductors: 'Adducteurs',
  biceps: 'Biceps',
  calves: 'Mollets',
  chest: 'Pectoraux',
  forearms: 'Avant-bras',
  glutes: 'Fessiers',
  hamstrings: 'Ischios',
  lats: 'Dorsaux',
  'lower back': 'Lombaires',
  'middle back': 'Haut du dos',
  neck: 'Cou',
  quadriceps: 'Quadriceps',
  shoulders: 'Épaules',
  traps: 'Trapèzes',
  triceps: 'Triceps',
};

const MATERIELS = {
  barbell: 'Barre',
  'e-z curl bar': 'Barre EZ',
  dumbbell: 'Haltères',
  machine: 'Machine',
  cable: 'Poulie',
  'body only': 'Poids du corps',
  kettlebells: 'Kettlebell',
  bands: 'Élastique',
};

// [identifiant free-exercise-db, nom FR, surcharges facultatives]
// Surcharges : m = matériel, p = muscles principaux, s = muscles secondaires, r = repos (s)
const MUSCU = [
  // — Pectoraux —
  ['Barbell_Bench_Press_-_Medium_Grip', 'Développé couché barre'],
  ['Barbell_Incline_Bench_Press_-_Medium_Grip', 'Développé incliné barre'],
  ['Dumbbell_Bench_Press', 'Développé couché haltères'],
  ['Incline_Dumbbell_Press', 'Développé incliné haltères'],
  ['Decline_Barbell_Bench_Press', 'Développé décliné barre'],
  ['Smith_Machine_Bench_Press', 'Développé couché à la Smith'],
  ['Machine_Bench_Press', 'Presse pectoraux (machine)'],
  ['Dumbbell_Flyes', 'Écarté couché haltères'],
  ['Incline_Dumbbell_Flyes', 'Écarté incliné haltères', { s: ['Épaules'] }],
  ['Butterfly', 'Pec deck (butterfly)'],
  ['Cable_Crossover', 'Écarté à la poulie vis-à-vis'],
  ['Pushups', 'Pompes'],
  ['Dips_-_Chest_Version', 'Dips (pectoraux)', { m: 'Poids du corps', s: ['Triceps', 'Épaules'] }],
  // — Épaules —
  ['Standing_Military_Press', 'Développé militaire barre'],
  ['Dumbbell_Shoulder_Press', 'Développé épaules haltères'],
  ['Arnold_Dumbbell_Press', 'Développé Arnold'],
  ['Machine_Shoulder_Military_Press', 'Développé épaules (machine)'],
  ['Side_Lateral_Raise', 'Élévations latérales haltères'],
  ['Cable_Seated_Lateral_Raise', 'Élévations latérales à la poulie'],
  ['Front_Dumbbell_Raise', 'Élévations frontales haltères'],
  ['Reverse_Flyes', 'Oiseau haltères', { s: ['Haut du dos'] }],
  ['Reverse_Machine_Flyes', 'Oiseau à la machine (pec deck inversé)', { s: ['Haut du dos'] }],
  ['Face_Pull', 'Face pull'],
  ['Upright_Barbell_Row', 'Rowing menton barre'],
  // — Triceps —
  ['Triceps_Pushdown', 'Extension triceps à la poulie (barre)'],
  ['Triceps_Pushdown_-_Rope_Attachment', 'Extension triceps à la poulie (corde)'],
  ['Cable_Rope_Overhead_Triceps_Extension', 'Extension triceps nuque à la poulie'],
  ['EZ-Bar_Skullcrusher', 'Barre au front (barre EZ)'],
  ['Close-Grip_Barbell_Bench_Press', 'Développé couché prise serrée'],
  ['Standing_Dumbbell_Triceps_Extension', 'Extension triceps haltère derrière la tête'],
  ['Tricep_Dumbbell_Kickback', 'Kickback triceps haltère'],
  ['Dips_-_Triceps_Version', 'Dips (triceps)'],
  // — Dos —
  ['Pullups', 'Tractions pronation'],
  ['Chin-Up', 'Tractions supination'],
  ['Wide-Grip_Lat_Pulldown', 'Tirage vertical prise large'],
  ['Close-Grip_Front_Lat_Pulldown', 'Tirage vertical prise serrée'],
  ['Bent_Over_Barbell_Row', 'Rowing barre buste penché'],
  ['One-Arm_Dumbbell_Row', 'Rowing haltère un bras'],
  ['Seated_Cable_Rows', 'Tirage horizontal à la poulie'],
  ['T-Bar_Row_with_Handle', 'Rowing T-bar'],
  ['Leverage_Iso_Row', 'Rowing à la machine'],
  ['Straight-Arm_Pulldown', 'Pull-over à la poulie bras tendus'],
  ['Barbell_Deadlift', 'Soulevé de terre', { p: ['Lombaires', 'Fessiers', 'Ischios'], s: ['Quadriceps', 'Trapèzes', 'Haut du dos', 'Avant-bras'], r: 180 }],
  ['Hyperextensions_Back_Extensions', 'Extensions lombaires (banc à 45°)', { m: 'Machine', s: ['Fessiers', 'Ischios'] }],
  ['Barbell_Shrug', 'Shrugs barre'],
  ['Dumbbell_Shrug', 'Shrugs haltères'],
  // — Biceps / avant-bras —
  ['Barbell_Curl', 'Curl barre'],
  ['EZ-Bar_Curl', 'Curl barre EZ'],
  ['Dumbbell_Bicep_Curl', 'Curl haltères'],
  ['Hammer_Curls', 'Curl marteau', { s: ['Avant-bras'] }],
  ['Incline_Dumbbell_Curl', 'Curl incliné haltères'],
  ['Preacher_Curl', 'Curl au pupitre (Larry Scott)'],
  ['Standing_Biceps_Cable_Curl', 'Curl à la poulie'],
  ['Concentration_Curls', 'Curl concentré'],
  ['Palms-Up_Barbell_Wrist_Curl_Over_A_Bench', 'Curl poignets à la barre'],
  // — Jambes —
  ['Barbell_Squat', 'Squat barre', { r: 180 }],
  ['Front_Barbell_Squat', 'Squat avant (front squat)', { r: 180 }],
  ['Leg_Press', 'Presse à cuisses'],
  ['Hack_Squat', 'Hack squat (machine)'],
  ['Smith_Machine_Squat', 'Squat à la Smith'],
  ['Goblet_Squat', 'Goblet squat'],
  ['Romanian_Deadlift', 'Soulevé de terre roumain'],
  ['Stiff-Legged_Dumbbell_Deadlift', 'Soulevé de terre jambes tendues haltères'],
  ['Sumo_Deadlift', 'Soulevé de terre sumo', { r: 180 }],
  ['Good_Morning', 'Good morning'],
  ['Lying_Leg_Curls', 'Leg curl allongé'],
  ['Seated_Leg_Curl', 'Leg curl assis'],
  ['Leg_Extensions', 'Leg extension'],
  ['Dumbbell_Lunges', 'Fentes haltères'],
  ['Barbell_Walking_Lunge', 'Fentes marchées barre'],
  ['Split_Squat_with_Dumbbells', 'Squat bulgare haltères'],
  ['Barbell_Hip_Thrust', 'Hip thrust barre'],
  ['Standing_Calf_Raises', 'Mollets debout (machine)'],
  ['Seated_Calf_Raise', 'Mollets assis (machine)'],
  ['Calf_Press_On_The_Leg_Press_Machine', 'Mollets à la presse'],
  ['Thigh_Adductor', 'Adducteurs (machine)'],
  ['Thigh_Abductor', 'Abducteurs (machine)'],
  // — Abdos —
  ['Crunches', 'Crunch'],
  ['Cable_Crunch', 'Crunch à la poulie'],
  ['Ab_Crunch_Machine', 'Crunch à la machine'],
  ['Hanging_Leg_Raise', 'Relevés de jambes suspendu'],
  ['Plank', 'Gainage (planche)'],
  ['Ab_Roller', 'Roulette abdominale', { m: 'Autre' }],
  ['Russian_Twist', 'Russian twist'],
];

const CARDIO = [
  ['Running_Treadmill', 'Tapis de course'],
  ['Walking_Treadmill', 'Marche sur tapis'],
  ['Bicycling_Stationary', 'Vélo'],
  ['Recumbent_Bike', 'Vélo semi-allongé'],
  ['Rowing_Stationary', 'Rameur'],
  ['Elliptical_Trainer', 'Elliptique'],
  ['Stairmaster', 'Escaliers (stepper)'],
  ['Rope_Jumping', 'Corde à sauter'],
];

async function existe(f) {
  try {
    await access(f);
    return true;
  } catch {
    return false;
  }
}

async function telecharger(url, fichier) {
  if (await existe(fichier)) return readFile(fichier);
  const rep = await fetch(url);
  if (!rep.ok) throw new Error(`Téléchargement impossible (${rep.status}) : ${url}`);
  const buf = Buffer.from(await rep.arrayBuffer());
  await mkdir(dirname(fichier), { recursive: true });
  await writeFile(fichier, buf);
  return buf;
}

/** Convertit en WebP en visant ~20 Ko (qualité dégressive). */
async function versWebp(source, cible) {
  let tampon;
  for (const qualite of [72, 62, 52, 42]) {
    tampon = await sharp(source).resize({ width: 520, withoutEnlargement: true }).webp({ quality: qualite, effort: 6 }).toBuffer();
    if (tampon.length <= 24_000) break;
  }
  await writeFile(cible, tampon);
  return tampon.length;
}

const slug = (id) => id.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function main() {
  await mkdir(CACHE, { recursive: true });
  await rm(DOSSIER_IMAGES, { recursive: true, force: true });
  await mkdir(DOSSIER_IMAGES, { recursive: true });
  const base = JSON.parse((await telecharger(`${BASE}/dist/exercises.json`, join(CACHE, 'exercises.json'))).toString('utf8'));
  const parId = new Map(base.map((e) => [e.id, e]));

  const trouver = (id) => {
    const e = parId.get(id);
    if (!e) throw new Error(`Exercice introuvable dans free-exercise-db : ${id}`);
    return e;
  };

  let total = 0;
  const image = async (e) => {
    // Certains exercices de la source n'ont pas d'image : on laisse l'emplacement vide.
    if (!e.images?.length) return undefined;
    // Première photo : position de départ ; deuxième (« -2 ») : position d'arrivée.
    const deux = e.images.slice(0, 2);
    if (PHOTOS_INVERSEES.has(e.id)) deux.reverse();
    for (const [i, chemin] of deux.entries()) {
      const src = await telecharger(`${BASE}/exercises/${chemin}`, join(CACHE, chemin));
      total += await versWebp(src, join(DOSSIER_IMAGES, `${slug(e.id)}${i ? '-2' : ''}.webp`));
    }
    return `${slug(e.id)}.webp`;
  };

  const exercices = [];
  for (const [id, nom, o = {}] of MUSCU) {
    const e = trouver(id);
    const principaux = o.p ?? e.primaryMuscles.map((m) => MUSCLES[m]).filter(Boolean);
    const secondaires = (o.s ?? e.secondaryMuscles.map((m) => MUSCLES[m]).filter(Boolean)).filter((m) => !principaux.includes(m));
    const materiel = CORRECTIONS.findLast((c) => c.source === e.id)?.apres.m ?? o.m ?? MATERIELS[e.equipment] ?? 'Autre';
    const corrige = CORRECTIONS.findLast((c) => c.source === e.id)?.apres;
    const reposSec = corrige?.r ?? o.r ?? (e.mechanic === 'compound' ? 150 : 90);
    exercices.push({
      source: e.id,
      nom,
      musclesPrincipaux: corrige?.p ?? principaux,
      musclesSecondaires: corrige?.s ?? [...new Set(secondaires)],
      materiel,
      reposSec,
      image: await image(e),
    });
  }

  // Deuxième vague : fiches écrites à la main, photos de la même base quand elles existent.
  const consignes = {};
  for (const [id, nom, materiel, musclesPrincipaux, musclesSecondaires, reposSec, consigne, photo] of EN_PLUS) {
    const cle = photo ?? (id.startsWith('cm-') ? undefined : id);
    exercices.push({ source: id, nom, musclesPrincipaux, musclesSecondaires, materiel, reposSec, image: cle && (await image(trouver(cle))) });
    consignes[id] = consigne;
  }

  const cardio = [];
  for (const [id, nom] of CARDIO) {
    const e = trouver(id);
    cardio.push({ source: e.id, nom, image: await image(e) });
  }

  const sortie = {
    source: 'free-exercise-db (github.com/yuhonas/free-exercise-db) — Unlicense (domaine public)',
    exercices,
    cardio,
  };
  await mkdir(dirname(SORTIE), { recursive: true });
  await writeFile(SORTIE, JSON.stringify(sortie, null, 1) + '\n');
  // Les consignes de la première vague restent celles du fichier.
  const fichier = join(RACINE, 'src', 'data', 'consignes.json');
  await writeFile(fichier, JSON.stringify({ ...JSON.parse(await readFile(fichier, 'utf8')), ...consignes }, null, 1) + '\n');
  const n = exercices.length + cardio.length;
  console.log(`${exercices.length} exercices + ${cardio.length} cardio, images : ${(total / 1024).toFixed(0)} Ko (moyenne ${(total / n / 1024).toFixed(1)} Ko)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
