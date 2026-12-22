// Chargement d'une barre : quels disques mettre de chaque côté.

import { arrondi, nombre } from './format';

/** Disques olympiques, du plus lourd au plus léger, avec leur couleur officielle. */
export const DISQUES = [
  { kg: 25, fond: '#c8261c', encre: '#ffffff', largeur: 50, hauteur: 100 },
  { kg: 20, fond: '#1d55b0', encre: '#ffffff', largeur: 44, hauteur: 100 },
  { kg: 15, fond: '#f2bd1d', encre: '#1b1a19', largeur: 38, hauteur: 87 },
  { kg: 10, fond: '#23804a', encre: '#ffffff', largeur: 34, hauteur: 75 },
  { kg: 5, fond: '#f1eee6', encre: '#1b1a19', largeur: 26, hauteur: 57 },
  { kg: 2.5, fond: '#c8261c', encre: '#ffffff', largeur: 19, hauteur: 46 },
  { kg: 1.25, fond: '#b9b6af', encre: '#1b1a19', largeur: 14, hauteur: 37 },
] as const;
export type Disque = (typeof DISQUES)[number];

/** Poids de la barre selon le matériel ; undefined si l'exercice ne se charge pas à la barre. */
export function poidsBarre(materiel?: string): number | undefined {
  return materiel === 'Barre' ? 20 : materiel === 'Barre EZ' ? 10 : undefined;
}

/** Disques d'un côté de la barre, et ce qui reste impossible à charger de ce côté. */
export function disquesParCote(charge: number, barre: number): { disques: Disque[]; reste: number } {
  let reste = Math.max(0, (charge - barre) / 2);
  const disques: Disque[] = [];
  for (const d of DISQUES) {
    while (reste >= d.kg - 1e-6) {
      disques.push(d);
      reste -= d.kg;
    }
  }
  return { disques, reste: arrondi(reste) };
}

export interface ChangementDisques {
  /** Disques de la prochaine série, d'un côté ; `neuf` : à ajouter. */
  cote: { disque: Disque; neuf: boolean }[];
  texte: string;
}

/** Ce qu'il faut changer de chaque côté pour passer d'une charge à l'autre ; undefined si rien. */
export function changerDisques(de: number, vers: number, barre: number): ChangementDisques | undefined {
  if (de === vers || de < barre || vers < barre) return undefined;
  const avant = disquesParCote(de, barre).disques.map((d) => d.kg as number);
  const apres = disquesParCote(vers, barre).disques;
  const reste = [...avant];
  const cote = apres.map((disque) => {
    const i = reste.indexOf(disque.kg);
    if (i >= 0) reste.splice(i, 1);
    return { disque, neuf: i < 0 };
  });
  const liste = (l: number[]) => l.map((k) => nombre(k, 2)).join(' + ');
  const mettre = cote.filter((c) => c.neuf).map((c) => c.disque.kg as number);
  if (!mettre.length && !reste.length) return undefined;
  const texte = [mettre.length ? `Mets ${liste(mettre)}` : '', reste.length ? `${mettre.length ? 'enlève' : 'Enlève'} ${liste(reste)}` : ''].filter(Boolean).join(', ');
  return { cote, texte: `${texte} de chaque côté` };
}

/** « Par côté : 25 + 10 + 2,5 », « 26 kg par haltère »… (vide s'il n'y a rien d'utile à dire). */
export function legendeCharge(charge: number, materiel?: string): string {
  const barre = poidsBarre(materiel);
  if (barre !== undefined) {
    if (charge < barre) return `Plus léger qu’une barre de ${barre} kg`;
    const { disques, reste } = disquesParCote(charge, barre);
    if (disques.length === 0 && reste === 0) return 'Barre seule';
    const liste = disques.map((d) => nombre(d.kg, 2)).join(' + ');
    if (reste === 0) return `Par côté : ${liste}`;
    return `Par côté : ${liste ? liste + ' + ' : ''}${nombre(reste, 2)} sans disque exact`;
  }
  if (materiel === 'Haltères') return `${nombre(charge, 2)} kg par haltère`;
  if (charge === 0) return 'Sans charge';
  if (materiel === 'Poids du corps') return `Lest de ${nombre(charge, 2)} kg`;
  return materiel ?? '';
}
