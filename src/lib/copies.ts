// Copies automatiques : après chaque séance et avant tout import, une copie complète est
// gardée dans une SECONDE base du téléphone (les 5 dernières, et toujours la plus complète). Elle protège d'une erreur ou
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

const richesse = (c: Pick<Copie, 'series' | 'seances' | 'poids'>) => c.series + c.seances + c.poids;
/** Le fichier sans son heure : deux copies du même contenu sont identiques. */
const contenu = (fichier: string) => fichier.replace(/"exporteLe":"[^"]*"/, '');

/** La copie qui contient le plus de choses (la plus récente à égalité). */
export async function meilleureCopie(): Promise<Copie | undefined> {
  const l = await copies.copies.orderBy('date').toArray();
  return l.reduce<Copie | undefined>((m, c) => (!m || richesse(c) >= richesse(m) ? c : m), undefined);
}

/** Garde `n` copies, dont toujours la plus complète : des données effacées par erreur ne la chassent pas. */
async function alleger(n: number) {
  const meilleure = (await meilleureCopie())?.id;
  const ids = (await copies.copies.orderBy('date').primaryKeys()).filter((id) => id !== meilleure);
  await copies.copies.bulkDelete(ids.slice(0, Math.max(0, ids.length - (n - 1))));
}

/** Garde une copie maintenant. Un échec n'est pas grave : il ne doit rien bloquer. */
export async function copierIci(): Promise<void> {
  try {
    const f = await exporterDonnees();
    const d = f.donnees;
    if (d.seances.length + d.poids.length + d.cardio.length === 0) return;
    const c: Copie = { date: Date.now(), seances: d.seances.length, series: d.series.length, poids: d.poids.length, fichier: JSON.stringify(f) };
    const derniere = await copies.copies.orderBy('date').last();
    if (derniere && contenu(derniere.fichier) === contenu(c.fichier)) return;
    try {
      await copies.copies.add(c);
    } catch (e) {
      // Stockage plein : on fait de la place parmi les anciennes copies, puis on réessaie.
      console.error('Copie automatique : nouvel essai', e);
      await alleger(2);
      await copies.copies.add({ ...c });
    }
    await alleger(NOMBRE);
  } catch (e) {
    console.error('Copie automatique impossible', e);
  }
}

/** Écran de secours : sort la meilleure copie du téléphone, même si la base principale ne s'ouvre plus. */
export async function sortirMeilleureCopie(): Promise<boolean> {
  const c = await meilleureCopie();
  if (!c) return false;
  await partagerFichier(`carnet-muscu-${dateLocale(c.date)}.json`, c.fichier, 'application/json');
  return true;
}

/** « Faire une copie de mes données » : le fichier sort du téléphone. Renvoie le message à afficher, ou null si annulé. */
export async function copierAilleurs(): Promise<string | null> {
  const f = await exporterDonnees();
  const r = await partagerFichier(`carnet-muscu-${dateLocale()}.json`, JSON.stringify(f), 'application/json');
  if (r === 'annule') return null;
  await ecrireReglage('derniereSauvegarde', Date.now());
  return r === 'partage' ? 'Copie partagée' : 'Copie téléchargée';
}
