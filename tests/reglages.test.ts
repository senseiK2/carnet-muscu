import { describe, expect, it } from 'vitest';
import { BaseMuscu } from '../src/lib/db';
import { ecrireReglages, lienMinuteur, lireReglages } from '../src/lib/reglages';

describe('Minuteur de l’iPhone', () => {
  it('l’ancienne case cochée devient « Tout seul », le reste est gardé', async () => {
    const base = new BaseMuscu('reglages-iphone');
    expect((await lireReglages(base)).minuteurIphone).toBe('non');
    await base.reglages.put({ cle: 'preferences', valeur: { minuteurIphone: true, pasCharge: 5 } });
    expect(await lireReglages(base)).toMatchObject({ minuteurIphone: 'auto', pasCharge: 5, son: true });
    await ecrireReglages({ minuteurIphone: 'bouton' }, base);
    expect((await lireReglages(base)).minuteurIphone).toBe('bouton');
    await base.reglages.put({ cle: 'preferences', valeur: { minuteurIphone: false } });
    expect((await lireReglages(base)).minuteurIphone).toBe('non');
  });
  it('durée entière, jamais nulle', () => {
    expect(lienMinuteur(149.6)).toBe('shortcuts://run-shortcut?name=Repos&input=text&text=150');
    expect(lienMinuteur(0)).toContain('text=1');
  });
});
