import { describe, expect, it } from 'vitest';
import { disquesParCote, legendeCharge } from '../src/lib/disques';

describe('disques', () => {
  it('charge chaque côté du plus lourd au plus léger', () => {
    const { disques, reste } = disquesParCote(97.5, 20);
    expect(disques.map((d) => d.kg)).toEqual([25, 10, 2.5, 1.25]);
    expect(reste).toBe(0);
    expect(disquesParCote(140, 20).disques.map((d) => d.kg)).toEqual([25, 25, 10]);
  });
  it('signale ce qui ne peut pas être chargé', () => {
    expect(disquesParCote(61, 20)).toMatchObject({ reste: 0.5 });
    expect(legendeCharge(61, 'Barre')).toBe('Par côté : 20 + 0,5 sans disque exact');
    expect(legendeCharge(15, 'Barre')).toBe('Plus léger qu’une barre de 20 kg');
  });
  it('légendes par matériel', () => {
    expect(legendeCharge(20, 'Barre')).toBe('Barre seule');
    expect(legendeCharge(30, 'Barre EZ')).toBe('Par côté : 10');
    expect(legendeCharge(26, 'Haltères')).toBe('26 kg par haltère');
    expect(legendeCharge(0, 'Poids du corps')).toBe('Sans charge');
    expect(legendeCharge(7.5, 'Poids du corps')).toBe('Lest de 7,5 kg');
  });
});
