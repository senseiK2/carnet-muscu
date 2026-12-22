// Formatage des nombres à la française (virgule décimale).

const formats = new Map<number, Intl.NumberFormat>();

export function nombre(n: number, decimales = 1): string {
  const arrondi = Math.round(n * 10 ** decimales) / 10 ** decimales;
  let f = formats.get(decimales);
  if (!f) formats.set(decimales, (f = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: decimales })));
  return f.format(arrondi);
}

export function kg(n: number): string {
  return nombre(n, 2);
}

/** « 80 kg × 8 » ; au poids du corps (charge 0) : « 8 reps » ; tenu dans le temps : « 45 s ». */
export function serieTexte(charge: number, reps: number, temps = false): string {
  const r = temps ? `${reps} s` : `${reps} rep${reps > 1 ? 's' : ''}`;
  if (charge === 0) return r;
  return `${kg(charge)} kg × ${temps ? r : reps}`;
}

/** Arrondit au centième pour éviter 82.49999 après des ±2,5. */
export function arrondi(n: number): number {
  return Math.round(n * 100) / 100;
}
