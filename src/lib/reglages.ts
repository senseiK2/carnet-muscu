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
  vibration: boolean;
  /** Bouton « Minuteur iPhone » pendant le repos (raccourci « Repos » à créer dans l'app Raccourcis). */
  minuteurIphone: boolean;
}

export const REGLAGES_DEFAUT: Reglages = {
  pasCharge: 2.5,
  pasHalteres: 1,
  pasReps: 1,
  reposEchauffement: 45,
  son: true,
  vibration: true,
  minuteurIphone: false,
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
  return { ...REGLAGES_DEFAUT, ...((r?.valeur as Partial<Reglages>) ?? {}) };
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
