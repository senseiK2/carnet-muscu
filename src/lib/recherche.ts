// Recherche tolérante aux accents, à la casse et aux fautes de frappe.
// « dev couche » trouve « Développé couché » ; « devlopé » aussi.

export function normaliser(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Distance de Damerau-Levenshtein (variante « alignement optimal ») : une
 * inversion de deux lettres voisines (« sqaut ») compte pour une seule faute. */
export function distance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cout = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cout);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

function tolerance(longueur: number): number {
  return longueur >= 7 ? 2 : longueur >= 4 ? 1 : 0;
}

/**
 * Score d'un mot de requête face à un mot du nom (plus petit = meilleur,
 * Infinity = pas de correspondance).
 */
function scoreMot(q: string, mot: string): number {
  if (mot.startsWith(q)) return 0;
  if (mot.includes(q) && q.length >= 3) return 1;
  const tol = tolerance(q.length);
  if (tol === 0) return Infinity;
  // Comparaison avec le début du mot (même longueur ± 1) et avec le mot entier.
  let meilleur = distance(q, mot);
  for (const l of [q.length - 1, q.length, q.length + 1]) {
    if (l > 0 && l <= mot.length) meilleur = Math.min(meilleur, distance(q, mot.slice(0, l)));
  }
  return meilleur <= tol ? 1 + meilleur : Infinity;
}

/**
 * Score d'un texte pour une requête : chaque mot de la requête doit trouver
 * un mot correspondant dans le texte. Renvoie Infinity si non trouvé.
 */
export function scoreRecherche(requete: string, texte: string): number {
  const q = normaliser(requete).split(' ').filter(Boolean);
  if (q.length === 0) return 0;
  const mots = normaliser(texte).split(' ').filter(Boolean);
  let total = 0;
  for (const mq of q) {
    let best = Infinity;
    for (const m of mots) best = Math.min(best, scoreMot(mq, m));
    if (best === Infinity) return Infinity;
    total += best;
  }
  return total;
}

/** Filtre et trie une liste selon la requête. */
export function rechercher<T>(liste: T[], requete: string, texte: (x: T) => string): T[] {
  if (!normaliser(requete)) return liste;
  return liste
    .map((x) => ({ x, s: scoreRecherche(requete, texte(x)) }))
    .filter((r) => r.s !== Infinity)
    .sort((a, b) => a.s - b.s || texte(a.x).localeCompare(texte(b.x), 'fr'))
    .map((r) => r.x);
}
