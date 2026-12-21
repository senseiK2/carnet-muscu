import { describe, expect, it } from 'vitest';
import { rechercher, scoreRecherche } from '../src/lib/recherche';

const noms = ['Développé couché barre', 'Développé incliné haltères', 'Curl barre', 'Squat barre', 'Écarté couché haltères'];

describe('Recherche tolérante', () => {
  it('« dev couche » trouve « Développé couché »', () => {
    expect(rechercher(noms, 'dev couche', (x) => x)[0]).toBe('Développé couché barre');
  });
  it('ignore accents et majuscules', () => {
    expect(rechercher(noms, 'ECARTE', (x) => x)).toEqual(['Écarté couché haltères']);
  });
  it('tolère les fautes de frappe', () => {
    expect(rechercher(noms, 'devlopé', (x) => x)).toContain('Développé couché barre');
    expect(rechercher(noms, 'sqaut', (x) => x)).toEqual(['Squat barre']);
  });
  it('n’invente pas de résultats', () => {
    expect(scoreRecherche('tractions', 'Curl barre')).toBe(Infinity);
  });
  it('requête vide : tout', () => {
    expect(rechercher(noms, '  ', (x) => x)).toHaveLength(noms.length);
  });
});
