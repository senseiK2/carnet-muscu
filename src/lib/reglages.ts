// Réglages persistés dans la table « reglages » (clé → valeur).

import { db, type BaseMuscu } from './db';

export interface Reglages {
  pasCharge: number;
  /** Pas de charge pour les haltères et kettlebells (souvent par 1 ou 2 kg). */
  pasHalteres: number;
  pasReps: number;
  /** Repos après une série d'échauffement (0 : pas de minuteur). */
  reposEchauffement: number;
  /** Objectif de poids de corps facultatif (kg). */
  objectifPoids?: number;
  son: boolean;
  /** « Fort » perce la musique dans des écouteurs. */
  volumeBip: 'doux' | 'fort';
  vibration: boolean;
  /**
   * Minuteur de l'iPhone, par le raccourci « Repos » de l'app Raccourcis : jamais, sur un
   * bouton pendant le repos, ou lancé tout seul à chaque série validée.
   */
  minuteurIphone: 'non' | 'bouton' | 'auto';
}

export const REGLAGES_DEFAUT: Reglages = {
  pasCharge: 2.5,
  pasHalteres: 1,
  pasReps: 1,
  reposEchauffement: 45,
  son: true,
  volumeBip: 'fort',
  vibration: true,
  minuteurIphone: 'non',
};

/** Lance le raccourci « Repos » de l'iPhone avec une durée en secondes : il sonne même écran verrouillé. */
export const lienMinuteur = (secondes: number) => `shortcuts://run-shortcut?name=Repos&input=text&text=${Math.max(1, Math.round(secondes))}`;

export async function lireReglage<T>(cle: string, defaut: T, base: BaseMuscu = db): Promise<T> {
  const r = await base.reglages.get(cle);
  return r === undefined ? defaut : (r.valeur as T);
}

export async function ecrireReglage(cle: string, valeur: unknown, base: BaseMuscu = db): Promise<void> {
  await base.reglages.put({ cle, valeur });
}

export async function lireReglages(base: BaseMuscu = db): Promise<Reglages> {
  const r = await base.reglages.get('preferences');
  const v = (r?.valeur as Partial<Reglages>) ?? {};
  // Première version de ce réglage : une simple case, cochée pour que le minuteur parte.
  const m = v.minuteurIphone as unknown;
  return { ...REGLAGES_DEFAUT, ...v, minuteurIphone: m === true ? 'auto' : m === 'bouton' || m === 'auto' ? m : 'non' };
}

export async function ecrireReglages(modif: Partial<Reglages>, base: BaseMuscu = db): Promise<void> {
  const actuel = await lireReglages(base);
  await base.reglages.put({ cle: 'preferences', valeur: { ...actuel, ...modif } });
}

/** Applique le thème enregistré (au lancement, après une restauration). */
export async function appliquerTheme() {
  document.documentElement.classList.toggle('clair', (await lireReglage<string>('theme', 'sombre')) === 'clair');
}

/** Pas de charge selon le matériel de l'exercice. */
export function pasPourMateriel(r: Reglages, materiel?: string): number {
  return materiel === 'Haltères' || materiel === 'Kettlebell' ? r.pasHalteres : r.pasCharge;
}
