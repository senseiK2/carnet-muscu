// Réglages persistés dans la table « reglages » (clé → valeur).

import { db, type BaseMuscu } from './db';

export interface Reglages {
  pasCharge: number;
  pasReps: number;
  son: boolean;
  vibration: boolean;
}

export const REGLAGES_DEFAUT: Reglages = {
  pasCharge: 2.5,
  pasReps: 1,
  son: true,
  vibration: true,
};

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
