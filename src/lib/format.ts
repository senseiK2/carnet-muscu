// Formatage des nombres à la française (virgule décimale).

export function nombre(n: number, decimales = 1): string {
  const arrondi = Math.round(n * 10 ** decimales) / 10 ** decimales;
  return arrondi.toLocaleString('fr-FR', { maximumFractionDigits: decimales });
}

export function kg(n: number): string {
  return nombre(n, 2);
}

/** « 80 kg × 8 » ; au poids du corps (charge 0) : « 8 reps ». */
export function serieTexte(charge: number, reps: number): string {
  return charge === 0 ? `${reps} rep${reps > 1 ? 's' : ''}` : `${kg(charge)} kg × ${reps}`;
}

/** Arrondit au centième pour éviter 82.49999 après des ±2,5. */
export function arrondi(n: number): number {
  return Math.round(n * 100) / 100;
}
