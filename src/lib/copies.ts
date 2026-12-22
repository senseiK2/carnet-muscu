// Copies automatiques : après chaque séance et avant tout import, une copie complète est
// gardée dans une SECONDE base du téléphone (les 5 dernières). Elle protège d'une erreur ou
// d'une base abîmée, pas de la suppression de l'appli : pour cela, il faut une copie ailleurs.

import Dexie, { type EntityTable } from 'dexie';
import { exporterDonnees, partagerFichier } from './export';
import { dateLocale } from './dates';
import { ecrireReglage } from './reglages';

export interface Copie {
  id?: number;
  date: number;
  seances: number;
  series: number;
  poids: number;
  /** Fichier de sauvegarde complet (JSON). */
  fichier: string;
}

class BaseCopies extends Dexie {
  copies!: EntityTable<Copie, 'id'>;
  constructor() {
    super('carnet-muscu-copies');
    this.version(1).stores({ copies: '++id, date' });
  }
}

export const copies = new BaseCopies();
const NOMBRE = 5;

/** Garde une copie maintenant. Un échec n'est pas grave : il ne doit rien bloquer. */
export async function copierIci(): Promise<void> {
  try {
    const f = await exporterDonnees();
    const d = f.donnees;
    if (d.seances.length + d.poids.length + d.cardio.length === 0) return;
    await copies.copies.add({ date: Date.now(), seances: d.seances.length, series: d.series.length, poids: d.poids.length, fichier: JSON.stringify(f) });
    const ids = await copies.copies.orderBy('date').primaryKeys();
    await copies.copies.bulkDelete(ids.slice(0, -NOMBRE));
  } catch (e) {
    console.error('Copie automatique impossible', e);
  }
}

/** « Faire une copie de mes données » : le fichier sort du téléphone. Renvoie le message à afficher, ou null si annulé. */
export async function copierAilleurs(): Promise<string | null> {
  const f = await exporterDonnees();
  const r = await partagerFichier(`carnet-muscu-${dateLocale()}.json`, JSON.stringify(f), 'application/json');
  if (r === 'annule') return null;
  await ecrireReglage('derniereSauvegarde', Date.now());
  return r === 'partage' ? 'Copie partagée' : 'Copie téléchargée';
}
