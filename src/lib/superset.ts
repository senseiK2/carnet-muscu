// Supersets : des exercices enchaînés sans repos, le repos venant à la fin du tour.
// Un superset est une liste d'identifiants d'exercices (2 ou plus). Modèles et
// séances en gardent la liste ; leurs exercices restent toujours côte à côte.

export type Supersets = number[][];

/** Groupes propres : exercices présents dans `ordre`, triés, jamais deux fois, 2 au minimum. */
export function normaliser(groupes: Supersets | undefined, ordre: number[]): Supersets {
  const vus = new Set<number>();
  const res: Supersets = [];
  for (const g of groupes ?? []) {
    const l = ordre.filter((id) => g.includes(id) && !vus.has(id));
    if (l.length < 2) continue;
    l.forEach((id) => vus.add(id));
    res.push(l);
  }
  return res;
}

/** Ordre où les membres d'un superset se suivent, à la place du premier d'entre eux. */
export function regrouper(ordre: number[], groupes: Supersets | undefined): number[] {
  return blocs(ordre, groupes).flat();
}

/** Liste découpée en blocs : un superset, ou un exercice seul. */
export function blocs(ordre: number[], groupes: Supersets | undefined): number[][] {
  const gs = normaliser(groupes, ordre);
  const res: number[][] = [];
  for (const id of ordre) {
    const g = gs.find((x) => x.includes(id));
    if (!g) res.push([id]);
    else if (g[0] === id) res.push(g);
  }
  return res;
}

/** Lie deux exercices ; si l'un est déjà dans un superset, l'autre (et son groupe) le rejoint. */
export function lier(groupes: Supersets | undefined, a: number, b: number): Supersets {
  const l = groupes ?? [];
  const ga = l.find((g) => g.includes(a)) ?? [a];
  const gb = l.find((g) => g.includes(b)) ?? [b];
  return [...l.filter((g) => g !== ga && g !== gb), [...new Set([...ga, ...gb])]];
}

export function sortir(groupes: Supersets | undefined, id: number): Supersets {
  return (groupes ?? []).map((g) => g.filter((x) => x !== id)).filter((g) => g.length > 1);
}

/** Coupe un superset juste après l'exercice `apres` (membres dans l'ordre). */
export function couper(groupes: Supersets | undefined, apres: number): Supersets {
  return (groupes ?? [])
    .flatMap((g) => {
      const i = g.indexOf(apres);
      return i < 0 ? [g] : [g.slice(0, i + 1), g.slice(i + 1)];
    })
    .filter((g) => g.length > 1);
}

export function remplacerDans(groupes: Supersets | undefined, ancien: number, nouveau: number): Supersets {
  return (groupes ?? []).map((g) => [...new Set(g.map((x) => (x === ancien ? nouveau : x)))]);
}

/** Déplace d'un cran : à l'intérieur de son superset, sinon tout le bloc passe le bloc voisin. */
export function deplacer(ordre: number[], groupes: Supersets | undefined, id: number, sens: -1 | 1): number[] {
  const l = blocs(ordre, groupes);
  const b = l.findIndex((x) => x.includes(id));
  if (b < 0) return ordre;
  const i = l[b].indexOf(id);
  const j = i + sens;
  if (j >= 0 && j < l[b].length) {
    const g = [...l[b]];
    [g[i], g[j]] = [g[j], g[i]];
    l[b] = g;
  } else if (b + sens >= 0 && b + sens < l.length) {
    [l[b], l[b + sens]] = [l[b + sens], l[b]];
  }
  return l.flat();
}

/** Ce qu'il reste à faire sur un exercice : nombre de séries, et si la prochaine est un échauffement. */
export interface EtatExercice {
  reste: number;
  echauffement: boolean;
}

/**
 * Prochain exercice d'un superset, chacun son tour.
 * - les échauffements passent d'abord ;
 * - puis l'exercice qui suit `dernier` (dernière série de travail faite), en
 *   sautant ceux qui sont finis ;
 * - `repos` : vrai si un nouveau tour commence, faux si on enchaîne.
 */
export function prochainDuGroupe(groupe: number[], etats: Map<number, EtatExercice>, dernier?: number): { id: number; repos: boolean } | null {
  const reste = (id: number) => (etats.get(id)?.reste ?? 0) > 0;
  const chauffe = groupe.find((id) => reste(id) && etats.get(id)!.echauffement);
  if (chauffe !== undefined) return { id: chauffe, repos: true };
  const i = dernier === undefined ? -1 : groupe.indexOf(dernier);
  for (let k = 1; k <= groupe.length; k++) {
    const id = groupe[(i + k) % groupe.length];
    if (reste(id)) return { id, repos: i + k >= groupe.length };
  }
  return null;
}

/**
 * Supersets à proposer pour un modèle après une séance où ils ont été changés,
 * exprimés avec les exercices du modèle ; null si rien ne change.
 * Un superset du modèle dont un exercice a été sauté n'est pas défait pour autant.
 */
export function supersetsModifies(
  modele: Supersets | undefined,
  seance: Supersets | undefined,
  faits: Set<number>,
  remplacements: { [ancien: number]: number } = {},
): Supersets | null {
  const origine = new Map(Object.entries(remplacements).map(([ancien, nouveau]) => [nouveau, Number(ancien)]));
  const cle = (g: number[]) => [...g].sort((a, b) => a - b).join();
  const s = (seance ?? [])
    .map((g) => g.filter((id) => faits.has(id)).map((id) => origine.get(id) ?? id))
    .filter((g) => g.length > 1);
  const dejaFait = (id: number) => faits.has(id) || (remplacements[id] !== undefined && faits.has(remplacements[id]));
  const nouveaux = new Map(s.map((g) => [cle(g), g]));
  const gardes: Supersets = [];
  let change = false;
  for (const g of modele ?? []) {
    const f = g.filter(dejaFait);
    if (f.length < 2) gardes.push(g);
    else if (nouveaux.delete(cle(f))) gardes.push(g);
    else change = true;
  }
  if (!change && nouveaux.size === 0) return null;
  const pris = new Set([...nouveaux.values()].flat());
  return [...gardes.map((g) => g.filter((id) => !pris.has(id))).filter((g) => g.length > 1), ...nouveaux.values()];
}
