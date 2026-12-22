// Utilitaires de dates, toujours en heure locale.
// On n'utilise jamais toISOString() pour obtenir une date du jour : en France,
// entre minuit et 1 h ou 2 h, elle renverrait la veille.

const deux = (n: number) => String(n).padStart(2, '0');

/** Date locale AAAA-MM-JJ d'un objet Date ou d'un horodatage. */
export function dateLocale(d: Date | number = new Date()): string {
  const x = typeof d === 'number' ? new Date(d) : d;
  return `${x.getFullYear()}-${deux(x.getMonth() + 1)}-${deux(x.getDate())}`;
}

/** Convertit AAAA-MM-JJ en Date locale à minuit. */
export function versDate(s: string): Date {
  const [a, m, j] = s.split('-').map(Number);
  return new Date(a, (m ?? 1) - 1, j ?? 1);
}

/** Ajoute n jours à une date AAAA-MM-JJ (gère les changements d'heure). */
export function ajouterJours(s: string, n: number): string {
  const d = versDate(s);
  d.setDate(d.getDate() + n);
  return dateLocale(d);
}

/** Lundi (AAAA-MM-JJ) de la semaine contenant la date donnée. Semaine du lundi au dimanche. */
export function debutSemaine(s: string): string {
  const d = versDate(s);
  const jour = (d.getDay() + 6) % 7; // 0 = lundi … 6 = dimanche
  d.setDate(d.getDate() - jour);
  return dateLocale(d);
}

/** Premier jour du mois (AAAA-MM-01). */
export function debutMois(s: string): string {
  return s.slice(0, 7) + '-01';
}

/** Premier jour de l'année (AAAA-01-01). */
export function debutAnnee(s: string): string {
  return s.slice(0, 4) + '-01-01';
}

/** Nombre de jours entre deux dates AAAA-MM-JJ (b - a). */
export function ecartJours(a: string, b: string): number {
  return Math.round((versDate(b).getTime() - versDate(a).getTime()) / 86_400_000);
}

const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** « lun. 3 févr. 2025 » */
export function formatDateLongue(s: string): string {
  const d = versDate(s);
  return `${JOURS[d.getDay()]} ${d.getDate()} ${MOIS[d.getMonth()]} ${d.getFullYear()}`;
}

/** « mardi 22 décembre » */
export function jourEnLettres(s: string): string {
  return versDate(s).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

/** « 3 févr. » */
export function formatDateCourte(s: string): string {
  const d = versDate(s);
  return `${d.getDate()} ${MOIS[d.getMonth()]}`;
}

/** « 3 sept. 2025 » : date courte avec l'année (records, dates anciennes). */
export function formatDateAnnee(s: string): string {
  return `${formatDateCourte(s)} ${s.slice(0, 4)}`;
}

/** Durée en « 1 h 05 » ou « 42 min ». */
export function formatDuree(ms: number): string {
  if (ms < 60_000) return '< 1 min';
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${deux(min % 60)}`;
}

/** Durée d'une séance ; undefined si elle a été saisie après coup (datée de midi pile, sa durée ne veut rien dire). */
export function dureeSeance(s: { date: string; debut: number; fin?: number }): number | undefined {
  return s.fin === undefined || s.debut === horodatage(s.date, 12) ? undefined : s.fin - s.debut;
}

/** Secondes en « 2:30 ». */
export function formatChrono(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${deux(s % 60)}`;
}

/** Horodatage correspondant à une date AAAA-MM-JJ à l'heure donnée (locale). */
export function horodatage(s: string, heures = 12, minutes = 0): number {
  const d = versDate(s);
  d.setHours(heures, minutes, 0, 0);
  return d.getTime();
}
