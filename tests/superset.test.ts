import { describe, expect, it } from 'vitest';
import { blocs, couper, deplacer, lier, normaliser, prochainDuGroupe, regrouper, sortir, supersetsModifies } from '../src/lib/superset';

describe('Groupes', () => {
  it('nettoie, regroupe et découpe', () => {
    expect(normaliser([[3, 1], [1, 2], [9, 2]], [1, 2, 3])).toEqual([[1, 3]]);
    expect(normaliser(undefined, [1])).toEqual([]);
    expect(regrouper([1, 2, 3, 4], [[1, 4]])).toEqual([1, 4, 2, 3]);
    expect(blocs([1, 2, 3], [[2, 3]])).toEqual([[1], [2, 3]]);
  });
  it('lie, sort et coupe', () => {
    expect(lier([], 1, 2)).toEqual([[1, 2]]);
    expect(lier([[1, 2], [3, 4]], 2, 3)).toEqual([[1, 2, 3, 4]]);
    expect(lier([[1, 2]], 1, 2)).toEqual([[1, 2]]);
    expect(sortir([[1, 2, 3]], 2)).toEqual([[1, 3]]);
    expect(sortir([[1, 2]], 2)).toEqual([]);
    expect(couper([[1, 2, 3, 4]], 2)).toEqual([[1, 2], [3, 4]]);
    expect(couper([[1, 2]], 1)).toEqual([]);
  });
  it('déplace dans le superset, ou le bloc entier', () => {
    expect(deplacer([1, 2, 3], [[2, 3]], 3, -1)).toEqual([1, 3, 2]);
    expect(deplacer([1, 2, 3], [[2, 3]], 2, -1)).toEqual([2, 3, 1]);
    expect(deplacer([1, 2, 3], [[2, 3]], 1, 1)).toEqual([2, 3, 1]);
    expect(deplacer([1, 2, 3], [], 3, 1)).toEqual([1, 2, 3]);
  });
});

/** Déroule un superset en entier : « A B | A B » (« | » = repos). */
function derouler(groupe: number[], plan: Record<number, string>, dernier?: number): string {
  const reste = new Map(groupe.map((id) => [id, [...plan[id]]]));
  let texte = '';
  for (;;) {
    const etats = new Map([...reste].map(([id, l]) => [id, { reste: l.length, echauffement: l[0] === 'e' }]));
    const p = prochainDuGroupe(groupe, etats, dernier);
    if (!p) return texte.trim();
    if (texte && p.repos) texte += '| ';
    const type = reste.get(p.id)!.shift()!;
    texte += `${p.id}${type === 'e' ? 'e' : ''} `;
    if (type !== 'e') dernier = p.id;
  }
}

describe('Déroulé', () => {
  it('alterne, repos à la fin du tour', () => {
    expect(derouler([1, 2], { 1: 'sss', 2: 'sss' })).toBe('1 2 | 1 2 | 1 2');
    expect(derouler([1, 2, 3], { 1: 'ss', 2: 'ss', 3: 'ss' })).toBe('1 2 3 | 1 2 3');
  });
  it('nombre de séries différent : les dernières se font seules, avec repos', () => {
    expect(derouler([1, 2], { 1: 'ssss', 2: 'ss' })).toBe('1 2 | 1 2 | 1 | 1');
    expect(derouler([1, 2], { 1: 'ss', 2: 'ssss' })).toBe('1 2 | 1 2 | 2 | 2');
  });
  it('échauffements d’abord ; lié en cours de route, on alterne quand même', () => {
    expect(derouler([1, 2], { 1: 'ss', 2: 'ess' })).toBe('2e 1 2 | 1 2');
    expect(derouler([1, 2], { 1: 'ss', 2: 'sss' }, 1)).toBe('2 | 1 2 | 1 2');
  });
});

describe('Proposition pour le modèle', () => {
  const faits = new Set([1, 2, 3]);
  it('rien si identique ou seulement un exercice sauté', () => {
    expect(supersetsModifies([[1, 2]], [[1, 2]], faits)).toBeNull();
    expect(supersetsModifies([[1, 4]], [], faits)).toBeNull();
    expect(supersetsModifies([[1, 2, 4]], [[1, 2]], faits)).toBeNull();
    expect(supersetsModifies([[1, 2]], [[2, 7]], new Set([2, 7]), { 1: 7 })).toBeNull();
  });
  it('superset ajouté, défait ou changé', () => {
    expect(supersetsModifies([], [[1, 2]], faits)).toEqual([[1, 2]]);
    expect(supersetsModifies([[1, 2]], [], faits)).toEqual([]);
    expect(supersetsModifies([[1, 2], [4, 5]], [[2, 3]], faits)).toEqual([[4, 5], [2, 3]]);
  });
});
